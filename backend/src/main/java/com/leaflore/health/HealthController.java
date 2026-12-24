package com.leaflore.health;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** For the outside uptime monitor. Public, so it says only up or down, never why. */
@RestController
class HealthController {

	private final DatabaseCheck database;

	HealthController(DatabaseCheck database) {
		this.database = database;
	}

	record HealthView(String status) {
	}

	@GetMapping("/api/health")
	ResponseEntity<HealthView> health() {
		return database.isUp() ? ResponseEntity.ok(new HealthView("up"))
				: ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new HealthView("down"));
	}

}
