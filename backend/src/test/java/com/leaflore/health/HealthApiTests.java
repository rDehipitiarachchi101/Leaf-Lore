package com.leaflore.health;

import java.util.Base64;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** What a logged-out visitor, such as the uptime monitor, can see. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class HealthApiTests {

	@Autowired
	MockMvc mvc;

	@MockitoBean
	DatabaseCheck database;

	@MockitoSpyBean
	JdbcIndexedSessionRepository sessions;

	@Test
	void saysOnlyUpOrDown() throws Exception {
		when(database.isUp()).thenReturn(true);
		mvc.perform(get("/api/health")).andExpect(status().isOk()).andExpect(content().string("{\"status\":\"up\"}"));

		when(database.isUp()).thenReturn(false);
		mvc.perform(get("/api/health"))
			.andExpect(status().isServiceUnavailable())
			.andExpect(content().string("{\"status\":\"down\"}"));
	}

	/** Some monitors send HEAD, which returns the status code alone. */
	@Test
	void answersHeadRequestsToo() throws Exception {
		when(database.isUp()).thenReturn(true);
		mvc.perform(head("/api/health")).andExpect(status().isOk());

		when(database.isUp()).thenReturn(false);
		mvc.perform(head("/api/health")).andExpect(status().isServiceUnavailable());
	}

	/** Otherwise anyone could make the database work by sending made-up cookies here. */
	@Test
	void aLoginCookieIsNeverLookedUpInTheDatabase() throws Exception {
		when(database.isUp()).thenReturn(true);
		Cookie madeUp = new Cookie("SESSION", Base64.getEncoder().encodeToString("made-up".getBytes()));

		mvc.perform(get("/api/health").cookie(madeUp)).andExpect(status().isOk());
		verify(sessions, never()).findById(anyString());

		// The same cookie anywhere else is looked up, so the check above would notice
		mvc.perform(get("/api/me/goal").cookie(madeUp)).andExpect(status().isUnauthorized());
		verify(sessions, atLeastOnce()).findById(anyString());
	}

	@Test
	void nothingElseBecamePublic() throws Exception {
		for (String path : new String[] { "/api/health/", "/api/health/db", "/api/healthz", "/api/me/goal",
				"/api/me/current-read", "/api/books/sessions", "/api/nope" }) {
			mvc.perform(get(path)).andExpect(status().isUnauthorized());
		}
		mvc.perform(post("/api/health").with(csrf())).andExpect(status().isUnauthorized());
	}

	/** Caddy doesn't route /actuator to the backend; this is the second lock. */
	@Test
	void actuatorOffersOnlyItsPlainHealthStatus() throws Exception {
		for (String endpoint : new String[] { "env", "beans", "configprops", "metrics", "loggers", "heapdump" }) {
			mvc.perform(get("/actuator/" + endpoint)).andExpect(status().isNotFound());
		}
		mvc.perform(get("/actuator/health"))
			.andExpect(content().string(not(containsString("components"))));
	}

}
