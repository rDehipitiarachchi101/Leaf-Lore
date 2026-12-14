package com.leaflore;

import com.jayway.jsonpath.JsonPath;
import com.leaflore.auth.AppUserDetails;

import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Helpers for running test requests as a particular logged-in reader. */
public final class TestAuth {

	public static final String TEST_PASSWORD = "correct horse battery";

	/** The seeded demo book, "The Lantern Orchard". */
	private static final long DEMO_BOOK_ID = 1;

	private TestAuth() {
	}

	/** Act as the seeded demo reader (id 1): daily goal 20, current read "The Lantern Orchard". */
	public static RequestPostProcessor demoReader() {
		return user(new AppUserDetails(1, "demo@example.com", null));
	}

	/** Create a brand-new account (daily goal 15) through the real signup endpoint, then act as that reader. */
	public static RequestPostProcessor signUpNewReader(MockMvc mvc, String email) throws Exception {
		return actAs(signUp(mvc, email), email);
	}

	/**
	 * Like {@link #signUpNewReader}, but the new reader is also reading "The Lantern Orchard", so they can log
	 * sittings. The demo account is read-only, so tests that write use one of these instead.
	 * <p>
	 * The current read is inserted directly because there is no "add a book" endpoint yet. Only use this in a
	 * {@code @Transactional} test: the rows are cleaned up by the test's rollback, not by this helper.
	 */
	public static RequestPostProcessor signUpReaderWithCurrentRead(MockMvc mvc, JdbcTemplate jdbc, String email)
			throws Exception {
		long id = signUp(mvc, email);
		jdbc.update("INSERT INTO my_book (user_id, book_id, status, starting_page) VALUES (?, ?, 'READING', 0)", id,
				DEMO_BOOK_ID);
		return actAs(id, email);
	}

	private static long signUp(MockMvc mvc, String email) throws Exception {
		String body = mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Test Reader", "email": "%s", "password": "%s", "dailyPageGoal": 15}
				""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn()
			.getResponse()
			.getContentAsString();
		return ((Number) JsonPath.read(body, "$.id")).longValue();
	}

	private static RequestPostProcessor actAs(long id, String email) {
		return user(new AppUserDetails(id, email, null));
	}

}
