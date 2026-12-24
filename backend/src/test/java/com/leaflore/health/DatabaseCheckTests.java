package com.leaflore.health;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** When the database counts as up or down, with a clock and a database the test controls. */
class DatabaseCheckTests {

	private Instant now = Instant.parse("2026-01-01T12:00:00Z");

	private final Clock clock = new Clock() {

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

	};

	private final JdbcTemplate jdbc = mock(JdbcTemplate.class);

	private final DatabaseCheck check = new DatabaseCheck(jdbc, clock);

	@Test
	void downUntilTheDatabaseFirstAnswers() {
		assertThat(check.isUp()).isFalse();
		check.run();
		assertThat(check.isUp()).isTrue();
	}

	@Test
	void downOnceTheLastAnswerIsTooOldAndUpAgainAfterANewOne() {
		check.run();
		now = now.plus(DatabaseCheck.MAX_AGE).minusMillis(1);
		assertThat(check.isUp()).isTrue();

		// No new answer, whether the checks are failing or one is stuck
		now = now.plusMillis(1);
		assertThat(check.isUp()).isFalse();

		check.run();
		assertThat(check.isUp()).isTrue();
	}

	@Test
	void aFailedCheckIsNotAnAnswer() {
		when(jdbc.queryForObject(anyString(), eq(Integer.class)))
			.thenThrow(new DataAccessResourceFailureException("connection refused"));
		check.run();
		assertThat(check.isUp()).isFalse();
	}

	@Test
	void askingForTheResultNeverQueriesTheDatabase() {
		check.run();
		for (int i = 0; i < 1000; i++) {
			check.isUp();
		}
		verify(jdbc, times(1)).queryForObject(anyString(), eq(Integer.class));
	}

}
