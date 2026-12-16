package com.leaflore.auth;

import java.util.UUID;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Signup holds a database connection for its transaction. If it needed a second one for the session,
 * a few signups at once could take the whole pool and then wait on each other.
 * With a pool of one, a second connection is never available, so a single signup shows the problem.
 */
@SpringBootTest(properties = { "spring.datasource.hikari.maximum-pool-size=1",
		"spring.datasource.hikari.connection-timeout=2000" })
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class SignupConnectionTests {

	/** Sent as a cookie and header like a browser does, because csrf() keeps its token in a session of its own. */
	private static final String CSRF_TOKEN = UUID.randomUUID().toString();

	private static final Cookie CSRF_COOKIE = new Cookie("XSRF-TOKEN", CSRF_TOKEN);

	@Autowired
	MockMvc mvc;

	@Test
	void signupWithALiveSessionNeedsOnlyOneConnection() throws Exception {
		Cookie demo = mvc.perform(post("/api/auth/demo").cookie(CSRF_COOKIE).header("X-XSRF-TOKEN", CSRF_TOKEN))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getCookie("SESSION");
		assertThat(demo).as("session cookie").isNotNull();

		mvc.perform(post("/api/auth/signup").cookie(CSRF_COOKIE, demo)
			.header("X-XSRF-TOKEN", CSRF_TOKEN)
			.contentType(MediaType.APPLICATION_JSON)
			.content("""
					{"displayName": "Ana", "email": "reader-%s@example.com", "password": "%s", "dailyPageGoal": 25}
					""".formatted(UUID.randomUUID(), TEST_PASSWORD))).andExpect(status().isCreated());
	}

}
