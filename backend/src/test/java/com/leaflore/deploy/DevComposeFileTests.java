package com.leaflore.deploy;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Without an address in front, Docker opens a port on every network interface, so the whole Wi-Fi could connect. */
class DevComposeFileTests {

	@Test
	void onlyThisMachineCanConnect() throws IOException {
		ComposeFile compose = new ComposeFile(Path.of("../docker-compose.yml"), Map.of());

		assertThat(compose.ports()).as("the dev password is public, so every port must start with 127.0.0.1")
			.isNotEmpty()
			.allMatch(port -> port.startsWith("127.0.0.1:"));
	}

}
