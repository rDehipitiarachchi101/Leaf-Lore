package com.leaflore.auth;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Who gets a session row in Postgres, and how long it may sit idle before it expires. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class SessionLifetimeTests {

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	/** Fresh context because csrf() in other tests makes the whole context keep CSRF tokens in a session. */
	@Test
	@DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD)
	void loggedOutRequestCreatesNoSession() throws Exception {
		int before = sessionCount();

		mvc.perform(get("/api/me/goal"))
			.andExpect(status().isUnauthorized())
			.andExpect(cookie().doesNotExist("SESSION"));

		assertThat(sessionCount()).isEqualTo(before);
	}

	@Test
	void demoSessionLastsTwoHours() throws Exception {
		assertThat(storedTimeout(demo())).isEqualTo(Duration.ofHours(2));
	}

	@Test
	void loginAfterTheDemoGetsTheFullFourteenDays() throws Exception {
		String email = freshEmail();
		signup(email);
		Cookie demo = demo();

		Cookie reader = login(email, demo);

		assertThat(reader.getValue()).isNotEqualTo(demo.getValue());
		assertThat(storedTimeout(reader)).isEqualTo(Duration.ofDays(14));
		mvc.perform(get("/api/auth/me").cookie(reader))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.email").value(email));
		mvc.perform(get("/api/auth/me").cookie(demo)).andExpect(status().isUnauthorized());
	}

	@Test
	void signupAfterTheDemoGetsTheFullFourteenDays() throws Exception {
		Cookie demo = demo();

		Cookie reader = signup(freshEmail(), demo);

		assertThat(reader.getValue()).isNotEqualTo(demo.getValue());
		assertThat(storedTimeout(reader)).isEqualTo(Duration.ofDays(14));
	}

	private static String freshEmail() {
		return "reader-" + UUID.randomUUID() + "@example.com";
	}

	private Cookie demo() throws Exception {
		return sessionFrom(post("/api/auth/demo"));
	}

	private Cookie signup(String email, Cookie... cookies) throws Exception {
		return sessionFrom(withCookies(post("/api/auth/signup"), cookies).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Ana", "email": "%s", "password": "%s", "dailyPageGoal": 25}
				""".formatted(email, TEST_PASSWORD)));
	}

	private Cookie login(String email, Cookie... cookies) throws Exception {
		return sessionFrom(withCookies(post("/api/auth/login"), cookies).contentType(MediaType.APPLICATION_JSON).content("""
				{"email": "%s", "password": "%s"}
				""".formatted(email, TEST_PASSWORD)));
	}

	/** MockMvc refuses an empty cookie list, so only add cookies when there are some. */
	private static MockHttpServletRequestBuilder withCookies(MockHttpServletRequestBuilder request, Cookie... cookies) {
		return cookies.length == 0 ? request : request.cookie(cookies);
	}

	private Cookie sessionFrom(MockHttpServletRequestBuilder request) throws Exception {
		Cookie session = mvc.perform(request.with(csrf()))
			.andExpect(status().is2xxSuccessful())
			.andReturn()
			.getResponse()
			.getCookie("SESSION");
		assertThat(session).as("session cookie").isNotNull();
		return session;
	}

	private int sessionCount() {
		return jdbc.queryForObject("SELECT count(*) FROM spring_session", Integer.class);
	}

	/** The idle limit saved with the session. The cookie holds the session id in Base64. */
	private Duration storedTimeout(Cookie session) {
		String id = new String(Base64.getDecoder().decode(session.getValue()), StandardCharsets.UTF_8);
		return Duration.ofSeconds(jdbc.queryForObject(
				"SELECT max_inactive_interval FROM spring_session WHERE session_id = ?", Integer.class, id));
	}

}
