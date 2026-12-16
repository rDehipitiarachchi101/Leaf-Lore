package com.leaflore.auth;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Who gets a session row in Postgres. */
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

	private int sessionCount() {
		return jdbc.queryForObject("SELECT count(*) FROM spring_session", Integer.class);
	}

}
