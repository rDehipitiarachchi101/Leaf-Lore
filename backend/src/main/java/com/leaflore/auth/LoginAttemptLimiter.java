package com.leaflore.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

/**
 * Blocks a key (email + client IP) after too many failed logins in a sliding window.
 * In memory, so the count is per server instance and resets on restart.
 */
@Component
class LoginAttemptLimiter {

	static final int MAX_FAILURES = 5;

	static final Duration WINDOW = Duration.ofMinutes(15);

	private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();

	private final Clock clock;

	LoginAttemptLimiter(Clock clock) {
		this.clock = clock;
	}

	boolean isBlocked(String key) {
		Deque<Instant> recent = failures.get(key);
		if (recent == null) {
			return false;
		}
		synchronized (recent) {
			dropExpired(recent);
			return recent.size() >= MAX_FAILURES;
		}
	}

	void recordFailure(String key) {
		Deque<Instant> recent = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
		synchronized (recent) {
			dropExpired(recent);
			recent.addLast(clock.instant());
		}
	}

	void reset(String key) {
		failures.remove(key);
	}

	private void dropExpired(Deque<Instant> recent) {
		Instant cutoff = clock.instant().minus(WINDOW);
		while (!recent.isEmpty() && recent.peekFirst().isBefore(cutoff)) {
			recent.removeFirst();
		}
	}

}
