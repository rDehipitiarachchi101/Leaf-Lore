package com.leaflore.auth;

import java.util.Locale;
import java.util.UUID;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Spring Session stores the reader's email with every session, so its column must hold any email signup accepts.
 * When it held only 100 characters, a longer email saved the account but could never start a session.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class LongEmailTests {

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	PasswordEncoder passwordEncoder;

	/** Only the domain is padded: signup refuses more than 64 characters before the @, or in one domain label. */
	private static String emailOfLength(int length, String local) {
		int padding = length - local.length() - "@.com".length();
		String email = local + "@" + ("d".repeat(49) + ".").repeat(5).substring(0, padding) + ".com";
		assertThat(email).hasSize(length);
		return email;
	}

	private static String uniqueLocalPart() {
		return UUID.randomUUID().toString().replace("-", "");
	}

	private Cookie login(String email) throws Exception {
		return mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"email": "%s", "password": "%s"}
				""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isOk())
			.andReturn()
			.getResponse()
			.getCookie("SESSION");
	}

	private void signUpLogOutAndLogInAgain(String email) throws Exception {
		Cookie firstSession = mvc
			.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
					{"displayName": "Long Email", "email": "%s", "password": "%s", "dailyPageGoal": 10}
					""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn()
			.getResponse()
			.getCookie("SESSION");

		mvc.perform(post("/api/auth/logout").cookie(firstSession).with(csrf())).andExpect(status().isNoContent());

		mvc.perform(get("/api/auth/me").cookie(login(email)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.email").value(email.toLowerCase(Locale.ROOT)));
	}

	@ParameterizedTest
	@ValueSource(ints = { 101, 254 })
	void aLongEmailCanSignUpLogOutAndLogInAgain(int length) throws Exception {
		signUpLogOutAndLogInAgain(emailOfLength(length, uniqueLocalPart()));
	}

	/** Signup checks the limit before lowercasing, and a dotted capital I becomes two characters. */
	@Test
	void anEmailThatGrowsPastTheLimitWhenLowercasedStillWorks() throws Exception {
		String email = emailOfLength(254, uniqueLocalPart().substring(0, 8) + "\u0130".repeat(50));
		assertThat(email.toLowerCase(Locale.ROOT)).hasSizeGreaterThan(254);

		signUpLogOutAndLogInAgain(email);
	}

	/** The old bug saved the account before the session failed, so such an account must be able to log in now. */
	@Test
	void anAccountTheOldLimitLockedOutCanLogIn() throws Exception {
		String email = emailOfLength(101, uniqueLocalPart());
		jdbc.update("INSERT INTO app_user (display_name, email, password_hash, daily_page_goal) VALUES (?, ?, ?, ?)",
				"Locked Out", email, passwordEncoder.encode(TEST_PASSWORD), 10);

		mvc.perform(get("/api/auth/me").cookie(login(email))).andExpect(status().isOk());
	}

}
