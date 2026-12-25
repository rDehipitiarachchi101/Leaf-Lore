package com.leaflore.health;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Properties;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Asks Postgres for a sign of life every few seconds and remembers when it last answered. Health requests only
 * read that time, so however many arrive, the database sees the same one small query.
 * <p>
 * Each check opens a connection of its own. One borrowed from the app's pool would have to wait when requests hold
 * them all, and health would say down while the database is fine.
 */
@Component
class DatabaseCheck {

	/**
	 * Three missed checks. Judging by age also covers a check that is still waiting for its answer.
	 */
	static final Duration MAX_AGE = Duration.ofSeconds(15);

	/**
	 * Seconds one check waits to connect, and then for each answer. Without a limit, a connection that died without
	 * a word (no reset, no close) would hold the check forever, and health would stay down until a restart.
	 */
	private static final String ANSWER_LIMIT = "3";

	private static final Logger log = LoggerFactory.getLogger(DatabaseCheck.class);

	private final JdbcTemplate jdbc;

	private final Clock clock;

	private volatile Instant lastAnswer = Instant.MIN;

	@Autowired
	DatabaseCheck(JdbcConnectionDetails database, Clock clock) {
		this(new JdbcTemplate(ownConnections(database)), clock);
	}

	DatabaseCheck(JdbcTemplate jdbc, Clock clock) {
		this.jdbc = jdbc;
		this.clock = clock;
	}

	@Scheduled(fixedDelayString = "PT5S")
	void run() {
		try {
			jdbc.queryForObject("SELECT 1", Integer.class);
			lastAnswer = clock.instant();
		}
		catch (DataAccessException e) {
			log.warn("Database check failed: {}", e.getMessage());
		}
	}

	boolean isUp() {
		return lastAnswer.isAfter(clock.instant().minus(MAX_AGE));
	}

	private static DriverManagerDataSource ownConnections(JdbcConnectionDetails database) {
		DriverManagerDataSource source = new DriverManagerDataSource(database.getJdbcUrl(), database.getUsername(),
				database.getPassword());
		Properties limits = new Properties();
		limits.setProperty("connectTimeout", ANSWER_LIMIT);
		limits.setProperty("socketTimeout", ANSWER_LIMIT);
		source.setConnectionProperties(limits);
		return source;
	}

}
