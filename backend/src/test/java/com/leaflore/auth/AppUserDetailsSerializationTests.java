package com.leaflore.auth;

import java.io.ByteArrayInputStream;
import java.io.ObjectInputStream;
import java.util.Base64;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Sessions outlive a deploy, so each build must be able to read the logins that earlier builds saved. */
class AppUserDetailsSerializationTests {

	/**
	 * new AppUserDetails(42, "reader@example.com", null), serialized and Base64-encoded.
	 * Don't regenerate it to make the test pass: a failure means a deploy would break every live session.
	 */
	private static final String SAVED_LOGIN = "rO0ABXNyACBjb20ubGVhZmxvcmUuYXV0aC5BcHBVc2VyRGV0YWlscwAAAAAAAAABAgADSgACaWRMAAVlbWFpbHQAEkxqYXZh"
			+ "L2xhbmcvU3RyaW5nO0wADHBhc3N3b3JkSGFzaHEAfgABeHAAAAAAAAAAKnQAEnJlYWRlckBleGFtcGxlLmNvbXA=";

	@Test
	void loginSavedByAnEarlierBuildStillLoads() throws Exception {
		byte[] saved = Base64.getDecoder().decode(SAVED_LOGIN);

		AppUserDetails login;
		try (ObjectInputStream in = new ObjectInputStream(new ByteArrayInputStream(saved))) {
			login = (AppUserDetails) in.readObject();
		}

		assertThat(login.getId()).isEqualTo(42);
		assertThat(login.getUsername()).isEqualTo("reader@example.com");
		assertThat(login.getPassword()).isNull();
	}

}
