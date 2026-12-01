package com.leaflore.auth;

import com.leaflore.user.AppUserRepository;

import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
class AppUserDetailsService implements UserDetailsService {

	private final AppUserRepository users;

	AppUserDetailsService(AppUserRepository users) {
		this.users = users;
	}

	@Override
	public UserDetails loadUserByUsername(String email) {
		return users.findByEmail(Emails.normalize(email))
			.filter(user -> user.getPasswordHash() != null) // e.g. the demo account
			.map(AppUserDetails::from)
			.orElseThrow(() -> new UsernameNotFoundException("No password login for that email"));
	}

}
