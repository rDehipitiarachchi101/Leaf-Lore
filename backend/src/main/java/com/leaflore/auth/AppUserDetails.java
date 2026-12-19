package com.leaflore.auth;

import java.util.Collection;
import java.util.List;

import com.leaflore.user.AppUser;

import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/**
 * The logged-in reader as Spring Security sees them. It is serialized into the
 * session row in Postgres, so it holds only the id and email; the password hash
 * is erased right after login.
 */
public class AppUserDetails implements UserDetails, CredentialsContainer {

	/** Fixed, so a new build can still read logins that an older build saved in Postgres. */
	private static final long serialVersionUID = 1L;

	private final long id;

	private final String email;

	private String passwordHash;

	public AppUserDetails(long id, String email, String passwordHash) {
		this.id = id;
		this.email = email;
		this.passwordHash = passwordHash;
	}

	static AppUserDetails from(AppUser user) {
		return new AppUserDetails(user.getId(), user.getEmail(), user.getPasswordHash());
	}

	public long getId() {
		return id;
	}

	@Override
	public String getUsername() {
		return email;
	}

	@Override
	public String getPassword() {
		return passwordHash;
	}

	@Override
	public Collection<? extends GrantedAuthority> getAuthorities() {
		return List.of();
	}

	@Override
	public void eraseCredentials() {
		passwordHash = null;
	}

}
