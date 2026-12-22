package com.leaflore.auth;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;
import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Login flows end to end: real signup/login endpoints, real session cookie stored in Postgres.
 * Each test uses a fresh email, so tests don't interfere with each other.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AuthApiTests {

	@Autowired
	MockMvc mvc;

	private static String freshEmail() {
		return "reader-" + UUID.randomUUID() + "@example.com";
	}

	private MvcResult signup(String email) throws Exception {
		return mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Ana", "email": "%s", "password": "%s", "dailyPageGoal": 25}
				""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn();
	}

	private MvcResult login(String email, String password) throws Exception {
		return mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"email": "%s", "password": "%s"}
				""".formatted(email, password)))
			.andReturn();
	}

	private static String detail(MvcResult result) throws Exception {
		return JsonPath.read(result.getResponse().getContentAsString(), "$.detail");
	}

	private static Cookie sessionCookie(MvcResult result) {
		Cookie cookie = result.getResponse().getCookie("SESSION");
		assertThat(cookie).as("session cookie").isNotNull();
		assertThat(cookie.isHttpOnly()).as("HttpOnly").isTrue();
		assertThat(result.getResponse().getHeaders("Set-Cookie")).anySatisfy(header -> assertThat(header)
			.startsWith("SESSION=")
			.contains("SameSite=Lax"));
		return cookie;
	}

	@Test
	void signupLogsYouInAndMeReturnsYou() throws Exception {
		String email = freshEmail();
		Cookie session = sessionCookie(signup(email));

		mvc.perform(get("/api/auth/me").cookie(session))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.displayName").value("Ana"))
			.andExpect(jsonPath("$.email").value(email))
			.andExpect(jsonPath("$.dailyPageGoal").value(25))
			.andExpect(jsonPath("$.demo").value(false));
	}

	@Test
	void optionsSaySignupIsOpenByDefault() throws Exception {
		mvc.perform(get("/api/auth/options")).andExpect(status().isOk()).andExpect(jsonPath("$.signupOpen").value(true));
	}

	@Test
	void emailIsCaseInsensitive() throws Exception {
		String email = freshEmail();
		signup(email);

		MvcResult result = login(email.toUpperCase(), TEST_PASSWORD);
		assertThat(result.getResponse().getStatus()).isEqualTo(200);
	}

	@Test
	void loginWithTheRightPasswordStartsASession() throws Exception {
		String email = freshEmail();
		signup(email);

		MvcResult result = login(email, TEST_PASSWORD);
		assertThat(result.getResponse().getStatus()).isEqualTo(200);
		mvc.perform(get("/api/me/goal").cookie(sessionCookie(result)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.dailyPageGoal").value(25));
	}

	@Test
	void wrongPasswordAndUnknownEmailGetTheSameGenericError() throws Exception {
		String email = freshEmail();
		signup(email);

		MvcResult wrongPassword = login(email, "not the password at all");
		MvcResult unknownEmail = login(freshEmail(), TEST_PASSWORD);

		assertThat(wrongPassword.getResponse().getStatus()).isEqualTo(401);
		assertThat(unknownEmail.getResponse().getStatus()).isEqualTo(401);
		assertThat(detail(wrongPassword)).isEqualTo("Email or password is incorrect").isEqualTo(detail(unknownEmail));
	}

	@Test
	void logoutEndsTheSession() throws Exception {
		Cookie session = sessionCookie(signup(freshEmail()));

		mvc.perform(post("/api/auth/logout").cookie(session).with(csrf())).andExpect(status().isNoContent());

		mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());
	}

	@Test
	void protectedEndpointsRequireLogin() throws Exception {
		mvc.perform(get("/api/me/goal")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
	}

	@Test
	void postWithoutCsrfTokenIsRejected() throws Exception {
		mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
			.content("{\"email\": \"a@example.com\", \"password\": \"whatever-long-enough\"}"))
			.andExpect(status().isForbidden());
	}

	/**
	 * Exactly what the browser does, with no test-only csrf() shortcut: get a token cookie,
	 * echo it in a header, sign up, log out, get a fresh token, log back in.
	 * Fresh context because csrf() in other tests swaps the CSRF token storage for the whole context.
	 */
	@Test
	@DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD)
	void browserFlowLogInAgainAfterLogout() throws Exception {
		String email = freshEmail();

		Cookie xsrf = freshCsrfCookie();
		MvcResult signedUp = mvc.perform(post("/api/auth/signup").cookie(xsrf).header("X-XSRF-TOKEN", xsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON).content("""
					{"displayName": "Ana", "email": "%s", "password": "%s", "dailyPageGoal": 25}
					""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn();
		Cookie session = sessionCookie(signedUp);

		// Logging out clears the CSRF cookie, as it does in the browser
		mvc.perform(post("/api/auth/logout").cookie(session, xsrf).header("X-XSRF-TOKEN", xsrf.getValue()))
			.andExpect(status().isNoContent());

		Cookie freshXsrf = freshCsrfCookie();
		mvc.perform(post("/api/auth/login").cookie(freshXsrf).header("X-XSRF-TOKEN", freshXsrf.getValue())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"email\": \"%s\", \"password\": \"%s\"}".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isOk());
	}

	private Cookie freshCsrfCookie() throws Exception {
		MvcResult result = mvc.perform(get("/api/auth/csrf")).andExpect(status().isNoContent()).andReturn();
		Cookie xsrf = result.getResponse().getCookie("XSRF-TOKEN");
		assertThat(xsrf).as("XSRF-TOKEN cookie").isNotNull();
		assertThat(xsrf.isHttpOnly()).as("readable by the frontend").isFalse();
		return xsrf;
	}

	@Test
	void duplicateEmailIsRefused() throws Exception {
		String email = freshEmail();
		signup(email);

		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Copy", "email": "%s", "password": "%s", "dailyPageGoal": 10}
				""".formatted(email.toUpperCase(), TEST_PASSWORD)))
			.andExpect(status().isConflict());
	}

	@Test
	void shortPasswordIsRejected() throws Exception {
		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Ana", "email": "%s", "password": "short", "dailyPageGoal": 10}
				""".formatted(freshEmail())))
			.andExpect(status().isBadRequest());
	}

	@Test
	void demoLoginNeedsNoPassword() throws Exception {
		MvcResult result = mvc.perform(post("/api/auth/demo").with(csrf()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.demo").value(true))
			.andReturn();

		mvc.perform(get("/api/me/current-read").cookie(sessionCookie(result)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.book.title").value("The Lantern Orchard"));
	}

	@Test
	void demoCanLogOut() throws Exception {
		MvcResult result = mvc.perform(post("/api/auth/demo").with(csrf())).andExpect(status().isOk()).andReturn();
		Cookie session = sessionCookie(result);
		mvc.perform(get("/api/me/current-read").cookie(session)).andExpect(status().isOk());

		// The demo is read-only, but logging out is not a write to its garden and must keep working
		mvc.perform(post("/api/auth/logout").cookie(session).with(csrf())).andExpect(status().isNoContent());

		mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());
	}

	@Test
	void demoAccountCannotBeEnteredWithAPassword() throws Exception {
		assertThat(login("demo@example.com", TEST_PASSWORD).getResponse().getStatus()).isEqualTo(401);
	}

	@Test
	void repeatedFailuresAreRateLimitedEvenWithTheRightPassword() throws Exception {
		String email = freshEmail();
		signup(email);

		for (int i = 0; i < LoginAttemptLimiter.MAX_FAILURES; i++) {
			assertThat(login(email, "wrong password number " + i).getResponse().getStatus()).isEqualTo(401);
		}
		assertThat(login(email, TEST_PASSWORD).getResponse().getStatus()).isEqualTo(429);
	}

}
