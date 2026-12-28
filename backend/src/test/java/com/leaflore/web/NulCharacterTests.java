package com.leaflore.web;

import java.net.URI;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Map;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static com.leaflore.TestAuth.demoReader;
import static com.leaflore.TestAuth.signUpReaderWithCurrentRead;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Postgres text can't hold a NUL character, so sending one is the caller's mistake (400), not a server error. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class NulCharacterTests {

	/** The six characters of a JSON escape. The JSON parser, not the Java compiler, turns them into a NUL. */
	private static final String JSON_NUL = "\\u0000";

	private static final String EMAIL = "reader@example.com";

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	private ResultActions logSitting(RequestPostProcessor reader, String pulledForward, String dragged) throws Exception {
		return mvc.perform(post("/api/me/current-read/sessions").with(reader).with(csrf())
			.contentType(MediaType.APPLICATION_JSON)
			.content("""
					{"pagesRead": 5, "localDate": "%s", "pulledForward": "%s", "dragged": "%s"}
					""".formatted(LocalDate.now(ZoneOffset.UTC), pulledForward, dragged)));
	}

	private ResultActions signup(String displayName, String email) throws Exception {
		return mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "%s", "email": "%s", "password": "%s", "dailyPageGoal": 10}
				""".formatted(displayName, email, TEST_PASSWORD)));
	}

	// URI.create, because a string template would encode the percent sign again

	@Test
	void isbnIsRefused() throws Exception {
		mvc.perform(get(URI.create("/api/books/sessions?isbn=%00")).with(demoReader())).andExpect(status().isBadRequest());
	}

	@Test
	void asinIsRefused() throws Exception {
		mvc.perform(get(URI.create("/api/books/sessions?asin=B0%00")).with(demoReader()))
			.andExpect(status().isBadRequest());
	}

	@Test
	void pulledForwardIsRefused() throws Exception {
		logSitting(signUpReaderWithCurrentRead(mvc, jdbc, EMAIL), "a" + JSON_NUL + "b", "fine")
			.andExpect(status().isBadRequest());
	}

	@Test
	void draggedIsRefused() throws Exception {
		logSitting(signUpReaderWithCurrentRead(mvc, jdbc, EMAIL), "fine", "a" + JSON_NUL + "b")
			.andExpect(status().isBadRequest());
	}

	@Test
	void displayNameIsRefused() throws Exception {
		signup("An" + JSON_NUL + "a", EMAIL).andExpect(status().isBadRequest());
	}

	/** Already refused by the email format check. */
	@Test
	void signupEmailIsRefused() throws Exception {
		signup("Ana", "an" + JSON_NUL + "a@example.com").andExpect(status().isBadRequest());
	}

	/** Login answers like any unknown email, so it gives nothing away. */
	@Test
	void loginEmailIsJustAWrongLogin() throws Exception {
		mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"email": "an%sa@example.com", "password": "%s"}
				""".formatted(JSON_NUL, TEST_PASSWORD)))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.detail").value("Email or password is incorrect"));
	}

	/** Only NUL is refused. Read with SQL, because Hibernate could answer from memory instead of the database. */
	@Test
	void tabsLineBreaksAccentsAndEmojiAreStoredUnchanged() throws Exception {
		RequestPostProcessor reader = signUpReaderWithCurrentRead(mvc, jdbc, EMAIL);
		logSitting(reader, "tab\\there, line\\nbreak, café 🌿 end", "two\\r\\nlines, naïve 📚 end")
			.andExpect(status().isCreated());
		Map<String, Object> sitting = jdbc.queryForMap("""
				SELECT s.pulled_forward, s.dragged FROM reading_session s
				JOIN my_book b ON b.id = s.my_book_id JOIN app_user u ON u.id = b.user_id WHERE u.email = ?
				""", EMAIL);
		assertThat(sitting).containsEntry("pulled_forward", "tab\there, line\nbreak, café 🌿 end")
			.containsEntry("dragged", "two\r\nlines, naïve 📚 end");

		signup("Zoë\\t🌿\\nReader", "zoe@example.com").andExpect(status().isCreated());
		assertThat(jdbc.queryForObject("SELECT display_name FROM app_user WHERE email = 'zoe@example.com'", String.class))
			.isEqualTo("Zoë\t🌿\nReader");
	}

}
