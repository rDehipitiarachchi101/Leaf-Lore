package com.leaflore.auth;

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
			@NotBlank @Size(max = 60) String displayName,
			@NotBlank @Email @Size(max = 254) String email,
			@NotNull @Size(min = 12, max = 128) String password,
			@NotNull @Positive @Max(1000) Integer dailyPageGoal) {
	}

	record LoginRequest(@NotBlank String email, @NotBlank String password) {
	}

	record MeView(long id, String displayName, String email, int dailyPageGoal, boolean demo) {
	}

}
