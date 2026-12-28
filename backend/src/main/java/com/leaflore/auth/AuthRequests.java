package com.leaflore.auth;

import com.leaflore.web.NoNulCharacter;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

final class AuthRequests {

	private AuthRequests() {
	}

	record SignupRequest(
			@NotBlank @Size(max = 60) @NoNulCharacter String displayName,
			@NotBlank @Email @Size(max = 254) String email,
			@NotNull @Size(min = 12, max = 128) String password,
			@NotNull @Positive @Max(1000) Integer dailyPageGoal) {
	}

	/**
	 * Same length limits as signup, so no real account is shut out. Validation runs before the email
	 * becomes a login-limiter key, so one request can't store a huge key.
	 */
	record LoginRequest(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 128) String password) {
	}

	record MeView(long id, String displayName, String email, int dailyPageGoal, boolean demo) {
	}

}
