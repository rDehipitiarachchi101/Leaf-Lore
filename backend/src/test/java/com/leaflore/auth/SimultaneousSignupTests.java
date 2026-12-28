package com.leaflore.auth;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import com.leaflore.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import static com.leaflore.TestAuth.TEST_PASSWORD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Signups for one email at the same moment all pass the "already exists" check, and the database's unique index
 * lets only one in. The others must hear 409, the same as when the account was already there.
 * Not @Transactional: every signup needs its own real transaction.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class SimultaneousSignupTests {

	private static final int SIGNUPS = 6;

	private static final String CSRF_TOKEN = UUID.randomUUID().toString();

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	@MockitoSpyBean
	PasswordEncoder passwordEncoder;

	private MockHttpServletResponse signup(String email) throws Exception {
		return mvc.perform(post("/api/auth/signup").cookie(new Cookie("XSRF-TOKEN", CSRF_TOKEN))
			.header("X-XSRF-TOKEN", CSRF_TOKEN)
			.contentType(MediaType.APPLICATION_JSON)
			.content("""
					{"displayName": "Ana", "email": "%s", "password": "%s", "dailyPageGoal": 25}
					""".formatted(email, TEST_PASSWORD))).andReturn().getResponse();
	}

	@Test
	void oneSignupWinsAndTheRestHearThatTheEmailIsTaken() throws Exception {
		// The password is encoded after the check and before the insert. Waiting there for the others means
		// every signup has passed the check before any row exists, so the race happens on every run.
		CyclicBarrier allPassedTheCheck = new CyclicBarrier(SIGNUPS);
		doAnswer(call -> {
			allPassedTheCheck.await(10, TimeUnit.SECONDS);
			return call.callRealMethod();
		}).when(passwordEncoder).encode(any());
		String email = "reader-" + UUID.randomUUID() + "@example.com";

		List<MockHttpServletResponse> responses = new ArrayList<>();
		ExecutorService threads = Executors.newFixedThreadPool(SIGNUPS);
		try {
			List<Future<MockHttpServletResponse>> pending = new ArrayList<>();
			for (int i = 0; i < SIGNUPS; i++) {
				pending.add(threads.submit(() -> signup(email)));
			}
			for (Future<MockHttpServletResponse> response : pending) {
				responses.add(response.get(30, TimeUnit.SECONDS));
			}
		}
		finally {
			threads.shutdownNow();
		}

		List<Integer> expected = new ArrayList<>(Collections.nCopies(SIGNUPS - 1, 409));
		expected.add(201);
		assertThat(responses).extracting(MockHttpServletResponse::getStatus).containsExactlyInAnyOrderElementsOf(expected);
		for (MockHttpServletResponse response : responses) {
			if (response.getStatus() == 409) {
				assertThat(response.getContentAsString()).contains("An account with that email already exists");
			}
		}
		assertThat(jdbc.queryForObject("SELECT count(*) FROM app_user WHERE email = ?", Integer.class, email)).isEqualTo(1);
	}

}
