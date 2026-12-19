package com.leaflore.auth;

import java.nio.charset.StandardCharsets;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Bcrypt only reads the first 72 bytes of a password, and Spring refuses longer ones with an exception.
 * Signup counts bytes, not characters: accented letters take 2 bytes in UTF-8 and most emoji take 4.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class SignupPasswordBytesTests {

	@Autowired
	MockMvc mvc;

	private static String newEmail() {
		return UUID.randomUUID() + "@example.com";
	}

	private ResultActions signup(String email, String password) throws Exception {
		return mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Byte Reader", "email": "%s", "password": "%s", "dailyPageGoal": 10}
				""".formatted(email, password)));
	}

	@Test
	void seventyTwoBytesIsAllowed() throws Exception {
		signup(newEmail(), "p".repeat(72)).andExpect(status().isCreated());
	}

	@Test
	void seventyThreeBytesIsAClearBadRequest() throws Exception {
		signup(newEmail(), "p".repeat(73)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value(containsString("72 bytes")));
	}

	@Test
	void accentedLettersCountAsTwoBytes() throws Exception {
		String accented = "é".repeat(37);
		assertThat(accented).hasSize(37);
		assertThat(accented.getBytes(StandardCharsets.UTF_8)).hasSize(74);

		signup(newEmail(), accented).andExpect(status().isBadRequest());
	}

	@Test
	void emojiCountAsFourBytes() throws Exception {
		signup(newEmail(), "🌿".repeat(18)).andExpect(status().isCreated());
		signup(newEmail(), "🌿".repeat(19)).andExpect(status().isBadRequest());
	}

	@Test
	void aRefusedSignupLeavesNoAccountBehind() throws Exception {
		String email = newEmail();
		signup(email, "p".repeat(73)).andExpect(status().isBadRequest());
		signup(email, "p".repeat(20)).andExpect(status().isCreated());
	}

}
