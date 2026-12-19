package com.leaflore.web;

import java.util.UUID;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The app refuses request bodies over 64 KB (leaflore.max-request-body) before they are parsed. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class RequestBodyLimitTests {

	private static final int LIMIT = 64 * 1024;

	@Autowired
	MockMvc mvc;

	/** A JSON body of exactly {@code size} bytes: one long display name and nothing else. */
	private static String bodyOfSize(int size) {
		String start = "{\"displayName\": \"";
		String end = "\"}";
		return start + "a".repeat(size - start.length() - end.length()) + end;
	}

	@Test
	void aBodyOneByteOverTheLimitIsRefusedWith413() throws Exception {
		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON)
			.content(bodyOfSize(LIMIT + 1)))
			.andExpect(status().isPayloadTooLarge())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.status").value(413))
			.andExpect(jsonPath("$.detail", containsString("64 KB")))
			.andExpect(jsonPath("$.instance").value("/api/auth/signup"));
	}

	@Test
	void aBodyExactlyAtTheLimitGetsPastTheFilter() throws Exception {
		// Not refused for size: it reaches validation, which rejects the missing fields
		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON)
			.content(bodyOfSize(LIMIT)))
			.andExpect(status().isBadRequest());
	}

	@Test
	void theLimitAppliesBeforeLoginAndCsrfChecks() throws Exception {
		// No login and no CSRF token: 413 rather than 401 or 403 shows the filter runs before security
		mvc.perform(post("/api/sessions").contentType(MediaType.APPLICATION_JSON).content(bodyOfSize(LIMIT + 1)))
			.andExpect(status().isPayloadTooLarge());
	}

	@Test
	void aNormalSignupStillWorks() throws Exception {
		String email = "reader-" + UUID.randomUUID() + "@example.com";
		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Ana", "email": "%s", "password": "%s", "dailyPageGoal": 25}
				""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated());
	}

}
