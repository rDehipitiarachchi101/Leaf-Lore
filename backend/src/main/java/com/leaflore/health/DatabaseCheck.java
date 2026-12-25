package com.leaflore.health;

import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Asks Postgres for a sign of life every few seconds and remembers when it last answered. Health requests only
 * read that time, so however many arrive, the database sees the same one small query.
 */
@Component
class DatabaseCheck {

	/**
	 * Three missed checks. Judging by age also covers a check that hangs: with the database gone, waiting for a
	 * connection takes 30 seconds to fail.
	 */
	static final Duration MAX_AGE = Duration.ofSeconds(15);

	/**
	 * How long one check waits for its answer. Without a limit, a connection that died without a word (no reset, no
	 * close) would hold the check forever, and health would stay down until a restart.
	 */
	private static final Duration ANSWER_LIMIT = Duration.ofSeconds(3);

	private static final Logger log = LoggerFactory.getLogger(DatabaseCheck.class);

	private final JdbcTemplate jdbc;

	private final Clock clock;

	private volatile Instant lastAnswer = Instant.MIN;

	DatabaseCheck(JdbcTemplate jdbc, Clock clock) {
		this.jdbc = jdbc;
		this.clock = clock;
	}

	@Scheduled(fixedDelayString = "PT5S")
	void run() {
		try {
			jdbc.execute((Connection connection) -> {
				// Only for this check: the pool puts its own setting back when it gets the connection back
				connection.setNetworkTimeout(Runnable::run, (int) ANSWER_LIMIT.toMillis());
				try (Statement statement = connection.createStatement()) {
					return statement.execute("SELECT 1");
				}
			});
			lastAnswer = clock.instant();
		}
		catch (DataAccessException e) {
			log.warn("Database check failed: {}", e.getMessage());
		}
	}

	boolean isUp() {
		return lastAnswer.isAfter(clock.instant().minus(MAX_AGE));
	}

}
