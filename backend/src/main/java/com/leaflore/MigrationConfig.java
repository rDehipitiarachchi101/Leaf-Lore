package com.leaflore;

import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class MigrationConfig {

	/**
	 * Migrations get connections of their own. The app's connections give up on a slow answer (socketTimeout in
	 * application.properties), which is right for a request but would cut off a long migration.
	 */
	@Bean
	FlywayConfigurationCustomizer migrationsHaveNoTimeLimit(JdbcConnectionDetails database) {
		return flyway -> flyway.dataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword());
	}

}
