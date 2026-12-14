package com.leaflore.auth;

import java.time.LocalDate;
import java.time.ZoneOffset;

import com.jayway.jsonpath.JsonPath;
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
import static com.leaflore.TestAuth.signUpReaderWithCurrentRead;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The demo account is shared by every visitor, so it can look at its garden but never change it.
 * Login and logout for the demo are covered in {@link AuthApiTests}, because they need real session cookies.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class DemoReadOnlyTests {

	private static final String ISBN = "9780000000002";

	/** How many sittings V4__seed_demo_sittings.sql gives the demo reader. */
	private static final int SEEDED_SITTINGS = 15;

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	private static String validSitting() {
		return """
				{"pagesRead": 12, "localDate": "%s", "pulledForward": "a visitor's note", "dragged": "b"}
				""".formatted(LocalDate.now(ZoneOffset.UTC));
	}

	private int sittingCount(RequestPostProcessor reader) throws Exception {
		String body = mvc.perform(get("/api/books/sessions").with(reader).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getContentAsString();
		return JsonPath.<Integer>read(body, "$.length()");
	}

	@Test
	void demoCannotLogASitting() throws Exception {
		int before = sittingCount(demoReader());

		mvc.perform(post("/api/me/current-read/sessions").with(demoReader()).with(csrf())
			.contentType(MediaType.APPLICATION_JSON).content(validSitting()))
			.andExpect(status().isForbidden())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.detail").value("The demo garden is read-only"));

		assertThat(sittingCount(demoReader())).isEqualTo(before);
	}

	@Test
	void demoIsRefusedEvenWithAnInvalidBody() throws Exception {
		// 403, not 400: the check runs before validation, so the visitor isn't told to fix the form
		mvc.perform(post("/api/me/current-read/sessions").with(demoReader()).with(csrf())
			.contentType(MediaType.APPLICATION_JSON).content("{\"pagesRead\": 0}"))
			.andExpect(status().isForbidden());
	}

	@Test
	void normalReaderCanStillLog() throws Exception {
		RequestPostProcessor reader = signUpReaderWithCurrentRead(mvc, jdbc, "reader@example.com");

		mvc.perform(post("/api/me/current-read/sessions").with(reader).with(csrf())
			.contentType(MediaType.APPLICATION_JSON).content(validSitting()))
			.andExpect(status().isCreated());

		mvc.perform(get("/api/books/sessions").with(reader).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(1)))
			.andExpect(jsonPath("$[0].pulledForward").value("a visitor's note"));
	}

	@Test
	void demoCanStillReadItsGarden() throws Exception {
		mvc.perform(get("/api/auth/me").with(demoReader())).andExpect(status().isOk()).andExpect(jsonPath("$.demo").value(true));
		mvc.perform(get("/api/me/current-read").with(demoReader())).andExpect(status().isOk());
		mvc.perform(get("/api/me/goal").with(demoReader())).andExpect(status().isOk());
		mvc.perform(get("/api/books/sessions").with(demoReader()).param("isbn", ISBN))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(SEEDED_SITTINGS)))
			.andExpect(jsonPath("$[*].pulledForward",
					hasItem("The council scene: the vote on closing the orchard came down to one keeper.")));
	}

	@Test
	void seededBookIsNotFinished() throws Exception {
		Integer pages = jdbc.queryForObject("SELECT sum(pages_read) FROM reading_session WHERE my_book_id = 1",
				Integer.class);
		assertThat(pages).isLessThan(312);
	}

}
