package com.leaflore.health;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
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

	@Test
	void nothingElseBecamePublic() throws Exception {
		for (String path : new String[] { "/api/health/", "/api/health/db", "/api/healthz", "/api/me/goal",
				"/api/me/current-read", "/api/books/sessions", "/api/nope" }) {
			mvc.perform(get(path)).andExpect(status().isUnauthorized());
		}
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
