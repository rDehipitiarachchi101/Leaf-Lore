package com.leaflore;

import com.jayway.jsonpath.JsonPath;
import com.leaflore.auth.AppUserDetails;

import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Helpers for running test requests as a particular logged-in reader. */
public final class TestAuth {

	public static final String TEST_PASSWORD = "correct horse battery";

	private TestAuth() {
	}

	/** Act as the seeded demo reader (id 1): daily goal 20, current read "The Lantern Orchard". */
	public static RequestPostProcessor demoReader() {
		return user(new AppUserDetails(1, "demo@example.com", null));
	}

	/** Create a brand-new account through the real signup endpoint, then act as that reader. */
	public static RequestPostProcessor signUpNewReader(MockMvc mvc, String email) throws Exception {
		String body = mvc.perform(post("/api/auth/signup").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("""
				{"displayName": "Test Reader", "email": "%s", "password": "%s", "dailyPageGoal": 15}
				""".formatted(email, TEST_PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn()
			.getResponse()
			.getContentAsString();
		long id = ((Number) JsonPath.read(body, "$.id")).longValue();
		return user(new AppUserDetails(id, email, null));
	}

}
