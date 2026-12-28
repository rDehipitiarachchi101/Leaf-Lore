package com.leaflore.auth;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A session cookie that can't be a real session id means "logged out", not a server error. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class BrokenSessionCookieTests {

	/** The cookie holds the session id in base64. This one decodes to three NUL characters. */
	private static final Cookie BROKEN = new Cookie("SESSION", "AAAA");

	@Autowired
	MockMvc mvc;

	@Test
	void aProtectedRouteAnswersUnauthorized() throws Exception {
		mvc.perform(get("/api/me/goal").cookie(BROKEN)).andExpect(status().isUnauthorized());
	}

	@Test
	void aPublicRouteStillWorks() throws Exception {
		mvc.perform(get("/api/auth/options").cookie(BROKEN)).andExpect(status().isOk());
	}

	@Test
	void theVisitorCanStillLogInAndGetsAWorkingCookie() throws Exception {
		Cookie fresh = mvc.perform(post("/api/auth/demo").cookie(BROKEN).with(csrf()))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getCookie("SESSION");
		assertThat(fresh).as("new session cookie").isNotNull();

		mvc.perform(get("/api/me/goal").cookie(fresh)).andExpect(status().isOk());
	}

}
