package com.leaflore.health;

import java.time.Clock;
import java.time.Duration;

import com.leaflore.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The real wiring, with nothing mocked but the time: the app keeps checking its database without being asked. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class HealthScheduleTests {

	private static final TestClock time = new TestClock();

	@TestBean
	Clock clock;

	static Clock clock() {
		return time;
	}

	@Autowired
	MockMvc mvc;

	@Test
	void theAppChecksItsDatabaseAgainAndAgain() {
		healthTurnsUp();

		// The last answer is now too old, so only a new check can turn it up again
		time.advance(Duration.ofMinutes(1));
		healthTurnsUp();
	}

	private void healthTurnsUp() {
		await().atMost(Duration.ofSeconds(15))
			.untilAsserted(() -> mvc.perform(get("/api/health")).andExpect(status().isOk()));
	}

}
