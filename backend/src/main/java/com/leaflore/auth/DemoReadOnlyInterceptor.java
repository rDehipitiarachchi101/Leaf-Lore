package com.leaflore.auth;

import java.util.Set;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Keeps the shared demo account look-only: every request that could change data is refused with a 403.
 * <p>
 * Why an MVC interceptor and not a Spring Security rule:
 * <ul>
 * <li>It blocks write methods, not a list of endpoints, so a write endpoint added later is covered without anyone
 * remembering to add a check.</li>
 * <li>It runs after Spring Security, so a logged-out request still gets 401 and a missing CSRF token still gets 403
 * exactly as before.</li>
 * <li>It runs before the request body is read and validated, so the demo gets "read-only" even for a bad body,
 * never a 400 that suggests the form could have worked.</li>
 * <li>Throwing {@link ResponseStatusException} reuses the existing problem-details error format, which the
 * frontend already shows. A Security rule would need its own hand-written JSON error handler, shared with CSRF
 * failures.</li>
 * </ul>
 */
@Component
class DemoReadOnlyInterceptor implements HandlerInterceptor {

	private static final Set<HttpMethod> SAFE_METHODS = Set.of(HttpMethod.GET, HttpMethod.HEAD, HttpMethod.OPTIONS,
			HttpMethod.TRACE);

	private final long demoUserId;

	DemoReadOnlyInterceptor(@Value("${leaflore.demo-user-id}") long demoUserId) {
		this.demoUserId = demoUserId;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (SAFE_METHODS.contains(HttpMethod.valueOf(request.getMethod()))) {
			return true;
		}
		// Read the id straight from the session: no database call, and the same setting that decides Me.demo.
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		if (authentication != null && authentication.getPrincipal() instanceof AppUserDetails principal
				&& principal.getId() == demoUserId) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "The demo garden is read-only");
		}
		return true;
	}

}
