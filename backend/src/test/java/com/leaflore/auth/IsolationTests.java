package com.leaflore.auth;

import java.time.LocalDate;
import java.time.ZoneOffset;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static com.leaflore.TestAuth.demoReader;
import static com.leaflore.TestAuth.signUpNewReader;
import static com.leaflore.TestAuth.signUpReaderWithCurrentRead;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The security guarantee: one reader can never see or change another reader's data.
 *
 * Books are shared (anyone can look one up by ISBN or ASIN), but a reader's copy of a book, their sittings and their
 * reflections belong to them alone. Every endpoint works out "whose data" from the logged-in reader, never from
 * anything in the request, so a stranger asking about the same book gets their own (empty) shelf back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class IsolationTests {

	private static final String ISBN = "9780000000002";

	private static final String ASIN = "B0DEMO0001";

	private static final String SECRET = "A reflection only its owner should ever see";

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	private static String today() {
		return LocalDate.now(ZoneOffset.UTC).toString();
	}

	@Test
	void anotherReaderCannotSeeYourSessions() throws Exception {
		// The owner is reading the same book as the demo reader: same book, different readers.
		RequestPostProcessor owner = signUpReaderWithCurrentRead(mvc, jdbc, "owner@example.com");
		RequestPostProcessor stranger = signUpNewReader(mvc, "stranger@example.com");

		// 1. The owner logs a sitting with a private reflection.
		mvc.perform(post("/api/me/current-read/sessions").with(owner).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"pagesRead": 12, "localDate": "%s", "pulledForward": "%s", "dragged": "Nothing"}
				""".formatted(today(), SECRET)))
			.andExpect(status().isCreated());

		// 2a. Same book by ISBN or ASIN: the book exists, but the stranger has no copy of it,
		//     so they get an empty list (not a 403, which would leak that someone else is reading it).
		mvc.perform(get("/api/books/sessions").with(stranger).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(0)))
			.andExpect(content().string(not(containsString(SECRET))));
		mvc.perform(get("/api/books/sessions").with(stranger).param("asin", ASIN))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(0)));

		// 2b. The /me endpoints answer about the stranger, never the owner.
		mvc.perform(get("/api/me/current-read").with(stranger)).andExpect(status().isNotFound());
		mvc.perform(get("/api/me/goal").with(stranger))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.dailyPageGoal").value(15));

		// 2c. Logging a sitting can't land on the owner's book: the stranger has no current read.
		mvc.perform(post("/api/me/current-read/sessions").with(stranger).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"pagesRead": 99, "localDate": "%s", "pulledForward": "intruder", "dragged": "intruder"}
				""".formatted(today())))
			.andExpect(status().isConflict());

		// 2d. The demo reader has its own copy of the same book, and still never sees the owner's sitting.
		mvc.perform(get("/api/books/sessions").with(demoReader()).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andExpect(content().string(not(containsString(SECRET))));

		// 3. The owner's data is exactly as they left it.
		mvc.perform(get("/api/books/sessions").with(owner).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(1)))
			.andExpect(jsonPath("$[0].pagesRead").value(12))
			.andExpect(jsonPath("$[0].pulledForward").value(SECRET))
			.andExpect(content().string(not(containsString("intruder"))));
	}

	@Test
	void requestsWithoutALoginAreRejected() throws Exception {
		mvc.perform(get("/api/books/sessions").param("isbn", ISBN)).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/me/current-read")).andExpect(status().isUnauthorized());
		mvc.perform(post("/api/me/current-read/sessions").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"pagesRead": 5, "localDate": "%s", "pulledForward": "a", "dragged": "b"}
				""".formatted(today())))
			.andExpect(status().isUnauthorized());
	}

}
