package com.leaflore.auth;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

import com.leaflore.auth.AuthRequests.LoginRequest;
import com.leaflore.auth.AuthRequests.MeView;
import com.leaflore.auth.AuthRequests.SignupRequest;
import com.leaflore.user.AppUser;
import com.leaflore.user.AppUserRepository;
import com.leaflore.user.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.hibernate.exception.ConstraintViolationException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Signup, login and demo entry. Logout is handled by Spring Security at POST /api/auth/logout. */
@RestController
@RequestMapping("/api/auth")
class AuthController {

	/** Same message for an unknown email and a wrong password, so login can't be used to probe for accounts. */
	private static final String BAD_LOGIN = "Email or password is incorrect";

	/**
	 * Bcrypt reads at most 72 bytes, and Spring refuses longer passwords with an exception. Counted in UTF-8
	 * bytes, not characters: accented letters take 2 bytes and most emoji take 4.
	 */
	static final int MAX_PASSWORD_BYTES = 72;

	/** The unique index on app_user's email (Flyway V3). */
	private static final String EMAIL_INDEX = "app_user_email_lower_idx";

	/** Anyone can start a demo session, so an idle one is dropped long before the normal 14 days. */
	private static final Duration DEMO_SESSION_TIMEOUT = Duration.ofHours(2);

	private final AppUserRepository users;

	private final PasswordEncoder passwordEncoder;

	private final AuthenticationManager authenticationManager;

	private final SecurityContextRepository securityContextRepository;

	private final LoginAttemptLimiter limiter;

	private final CurrentUser currentUser;

	private final long demoUserId;

	private final boolean signupOpen;

	private final Duration sessionTimeout;

	AuthController(AppUserRepository users, PasswordEncoder passwordEncoder, AuthenticationManager authenticationManager,
			SecurityContextRepository securityContextRepository, LoginAttemptLimiter limiter, CurrentUser currentUser,
			@Value("${leaflore.demo-user-id}") long demoUserId,
			@Value("${leaflore.signup-open}") boolean signupOpen,
			@Value("${spring.session.timeout}") Duration sessionTimeout) {
		this.users = users;
		this.passwordEncoder = passwordEncoder;
		this.authenticationManager = authenticationManager;
		this.securityContextRepository = securityContextRepository;
		this.limiter = limiter;
		this.currentUser = currentUser;
		this.demoUserId = demoUserId;
		this.signupOpen = signupOpen;
		this.sessionTimeout = sessionTimeout;
	}

	record AuthOptions(boolean signupOpen) {
	}

	/** Lets the login page know whether to offer signup. The real gate is the check in signup() below. */
	@GetMapping("/options")
	AuthOptions options() {
		return new AuthOptions(signupOpen);
	}

	@PostMapping("/signup")
	@ResponseStatus(HttpStatus.CREATED)
	@Transactional
	MeView signup(@Valid @RequestBody SignupRequest request, HttpServletRequest http, HttpServletResponse response) {
		if (!signupOpen) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Accounts are coming soon");
		}
		if (request.password().getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password is too long: at most " + MAX_PASSWORD_BYTES
					+ " bytes. Accented letters and emoji count as 2 to 4 bytes each.");
		}
		String email = Emails.normalize(request.email());
		if (users.existsByEmail(email)) {
			throw emailTaken();
		}
		AppUser user = new AppUser(request.displayName().strip(), email, passwordEncoder.encode(request.password()),
				request.dailyPageGoal());
		try {
			user = users.save(user);
		}
		catch (DataIntegrityViolationException e) {
			// Another signup for this email got in after the check above
			if (e.getCause() instanceof ConstraintViolationException violation
					&& EMAIL_INDEX.equals(violation.getConstraintName())) {
				throw emailTaken();
			}
			throw e;
		}
		startSession(AppUserDetails.from(user), sessionTimeout, http, response);
		return toView(user);
	}

	@PostMapping("/login")
	MeView login(@Valid @RequestBody LoginRequest request, HttpServletRequest http, HttpServletResponse response) {
		String email = Emails.normalize(request.email());
		String limitKey = email + "|" + http.getRemoteAddr();
		if (limiter.isBlocked(limitKey)) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many attempts. Try again in a few minutes.");
		}
		Authentication authentication;
		try {
			authentication = authenticationManager
				.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(email, request.password()));
		}
		catch (AuthenticationException e) {
			limiter.recordFailure(limitKey);
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, BAD_LOGIN);
		}
		limiter.reset(limitKey);
		AppUserDetails principal = (AppUserDetails) authentication.getPrincipal();
		startSession(principal, sessionTimeout, http, response);
		return toView(users.findById(principal.getId()).orElseThrow());
	}

	/** "Try the demo": logs into the shared demo account without any password. */
	@PostMapping("/demo")
	MeView demo(HttpServletRequest http, HttpServletResponse response) {
		AppUser demoUser = users.findById(demoUserId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Demo account is missing"));
		startSession(AppUserDetails.from(demoUser), DEMO_SESSION_TIMEOUT, http, response);
		return toView(demoUser);
	}

	@GetMapping("/me")
	MeView me() {
		return toView(currentUser.get());
	}

	/**
	 * Hands the browser a fresh XSRF-TOKEN cookie. Needed after logout, which clears the old one,
	 * so the next login POST has a token to echo back.
	 */
	@GetMapping("/csrf")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void csrf(CsrfToken token) {
		token.getToken(); // reading the deferred token makes Spring write the cookie
	}

	private static ResponseStatusException emailTaken() {
		return new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists");
	}

	private void startSession(AppUserDetails principal, Duration timeout, HttpServletRequest http,
			HttpServletResponse response) {
		principal.eraseCredentials();
		// New session id on login, so a session id planted before login (session fixation) is useless
		if (http.getSession(false) != null) {
			http.changeSessionId();
		}
		SecurityContext context = SecurityContextHolder.createEmptyContext();
		context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities()));
		SecurityContextHolder.setContext(context);
		securityContextRepository.saveContext(context, http, response);
		// Set on every login, because one after the demo keeps the same session and its short timeout
		http.getSession().setMaxInactiveInterval((int) timeout.toSeconds());
	}

	private MeView toView(AppUser user) {
		return new MeView(user.getId(), user.getDisplayName(), user.getEmail(), user.getDailyPageGoal(),
				user.getId() == demoUserId);
	}

}
