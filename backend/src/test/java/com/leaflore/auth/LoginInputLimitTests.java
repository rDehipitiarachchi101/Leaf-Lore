package com.leaflore.auth;

import java.util.UUID;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static com.leaflore.TestAuth.signUpNewReader;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Login refuses over-long fields before the email is used as a login-limiter key,
 * so one request can't make the limiter hold a huge key in memory.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class LoginInputLimitTests {

	@Autowired
	MockMvc mvc;

	/** An email of exactly {@code length} characters, unique per call. */
	private static String emailOfLength(int length) {
		String domain = "@example.com";
		String local = UUID.randomUUID().toString().replace("-", "");
		return local + "a".repeat(length - local.length() - domain.length()) + domain;
	}

	private ResultActions login(String email, String password) throws Exception {
		return mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"email": "%s", "password": "%s"}
				""".formatted(email, password)));
	}

	@Test
	void anEmailOverTheLimitIsRefusedAndNeverCountsTowardTheLimiter() throws Exception {
		String tooLong = emailOfLength(255);
		// More attempts than the limiter allows: still 400 every time, never 429, so no key was stored
		for (int i = 0; i <= LoginAttemptLimiter.MAX_FAILURES; i++) {
			login(tooLong, "wrong password!").andExpect(status().isBadRequest());
		}
	}

	@Test
	void anEmailAtTheLimitStillReachesTheLoginCheck() throws Exception {
		login(emailOfLength(254), "wrong password!").andExpect(status().isUnauthorized());
	}

	@Test
	void aPasswordOverTheLimitIsRefused() throws Exception {
		login(emailOfLength(60), "p".repeat(129)).andExpect(status().isBadRequest());
	}

	@Test
	void aPasswordAtTheLimitStillReachesTheLoginCheck() throws Exception {
		login(emailOfLength(60), "p".repeat(128)).andExpect(status().isUnauthorized());
	}

	@Test
	void aWrongPasswordLongerThanBcryptsLimitIsJustAFailedLogin() throws Exception {
		// A real account, so the password is checked against its real hash, not the unknown-user dummy
		String email = emailOfLength(60);
		signUpNewReader(mvc, email);
		String wrong = TEST_PASSWORD + "x".repeat(100 - TEST_PASSWORD.length());

		login(email, wrong).andExpect(status().isUnauthorized());
	}

}
