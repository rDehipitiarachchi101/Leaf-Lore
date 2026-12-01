package com.leaflore.auth;

import java.util.Locale;

final class Emails {

	private Emails() {
	}

	/** One canonical form, so "Ana@Mail.com" and "ana@mail.com" are the same account. */
	static String normalize(String email) {
		return email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
	}

}
