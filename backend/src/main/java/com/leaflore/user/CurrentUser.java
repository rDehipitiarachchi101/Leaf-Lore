package com.leaflore.user;

import com.leaflore.auth.AppUserDetails;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * The single place that answers "who is making this request?", from the logged-in session.
 * Every per-user query goes through this, never through a user id sent by the browser.
 */
@Component
public class CurrentUser {

	private final AppUserRepository users;

	public CurrentUser(AppUserRepository users) {
		this.users = users;
	}

	public AppUser get() {
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		if (authentication == null || !(authentication.getPrincipal() instanceof AppUserDetails principal)) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in");
		}
		return users.findById(principal.getId())
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account no longer exists"));
	}

}
