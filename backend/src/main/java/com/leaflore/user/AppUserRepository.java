package com.leaflore.user;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {

	/** Emails are stored lowercased, so callers pass a normalized email. */
	Optional<AppUser> findByEmail(String email);

	boolean existsByEmail(String email);

}
