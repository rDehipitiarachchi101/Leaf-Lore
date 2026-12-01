package com.leaflore.auth;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static com.leaflore.TestAuth.demoReader;
import static com.leaflore.TestAuth.signUpNewReader;

/**
 * The security guarantee: one reader can never see or change another reader's data.
 *
 * Available helpers (com.leaflore.TestAuth):
 *   demoReader()                 act as the seeded demo reader, who has a current read
 *                                ("The Lantern Orchard", ISBN 9780000000002) and a goal of 20
 *   signUpNewReader(mvc, email)  create a fresh account and act as it (no books, goal 15)
 *
 * Use them with .with(...) on a request, e.g. mvc.perform(get("/api/me/goal").with(reader)).
 * POST requests also need .with(csrf()).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class IsolationTests {

	@Autowired
	MockMvc mvc;

	@Test
	@Disabled("TODO: write the isolation assertions, then remove @Disabled")
	void anotherReaderCannotSeeTheDemoReadersSessions() throws Exception {
		RequestPostProcessor demo = demoReader();
		RequestPostProcessor stranger = signUpNewReader(mvc, "stranger@example.com");

		// TODO:
		// 1. As the demo reader, log a session with a reflection only they should ever see.
		// 2. As the stranger, try every way you can think of to reach it:
		//    - GET /api/books/sessions for the same book (by ISBN, by ASIN)
		//    - GET /api/me/current-read and GET /api/me/goal
		//    - POST a session of your own
		//    Decide what each response SHOULD be, and assert it.
		// 3. Finally, as the demo reader again, confirm their data is unchanged.
	}

}
