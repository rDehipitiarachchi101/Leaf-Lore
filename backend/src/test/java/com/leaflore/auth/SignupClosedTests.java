package com.leaflore.auth;

import com.leaflore.TestcontainersConfiguration;
import com.leaflore.user.AppUserRepository;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** With signup switched off, nobody can create an account, but the demo still works. */
@SpringBootTest(properties = "leaflore.signup-open=false")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class SignupClosedTests {

	@Autowired
	MockMvc mvc;

	@Autowired
	AppUserRepository users;

	@Test
	void signupIsRefusedAndCreatesNoAccount() throws Exception {
		mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Early", "email": "early@example.com", "password": "%s", "dailyPageGoal": 10}
				""".formatted(TEST_PASSWORD)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.detail").value("Accounts are coming soon"));
		assertThat(users.existsByEmail("early@example.com")).isFalse();
	}

	@Test
	void optionsSaySignupIsClosedAndTheDemoStillWorks() throws Exception {
		mvc.perform(get("/api/auth/options")).andExpect(status().isOk()).andExpect(jsonPath("$.signupOpen").value(false));
		mvc.perform(post("/api/auth/demo").with(csrf())).andExpect(status().isOk());
	}

}
