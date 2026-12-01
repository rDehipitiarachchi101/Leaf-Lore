package com.leaflore.user;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "app_user")
public class AppUser {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	private String displayName;

	private String email;

	private String passwordHash;

	private int dailyPageGoal;

	private Integer yearlyBookGoal;

	protected AppUser() {
	}

	public AppUser(String displayName, String email, String passwordHash, int dailyPageGoal) {
		this.displayName = displayName;
		this.email = email;
		this.passwordHash = passwordHash;
		this.dailyPageGoal = dailyPageGoal;
	}

	public Long getId() {
		return id;
	}

	public String getDisplayName() {
		return displayName;
	}

	public String getEmail() {
		return email;
	}

	public String getPasswordHash() {
		return passwordHash;
	}

	public int getDailyPageGoal() {
		return dailyPageGoal;
	}

	public Integer getYearlyBookGoal() {
		return yearlyBookGoal;
	}

}
