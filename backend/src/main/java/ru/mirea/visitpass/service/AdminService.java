package ru.mirea.visitpass.service;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.mirea.visitpass.domain.UserAccount;
import ru.mirea.visitpass.domain.UserRole;
import ru.mirea.visitpass.dto.admin.AuditEventDto;
import ru.mirea.visitpass.dto.admin.CreateUserDto;
import ru.mirea.visitpass.dto.admin.CreateUserResponse;
import ru.mirea.visitpass.dto.admin.ResetPasswordResponse;
import ru.mirea.visitpass.dto.admin.UpdateUserDto;
import ru.mirea.visitpass.dto.admin.UserResponse;
import ru.mirea.visitpass.error.ResourceNotFoundException;
import ru.mirea.visitpass.filter.AuditSpecifications;
import ru.mirea.visitpass.repository.AuditEventRepository;
import ru.mirea.visitpass.repository.UserAccountRepository;

import java.util.Locale;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class AdminService {

  private static final int TEMP_PASSWORD_LENGTH = 12;
  private static final String ALPHABET =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

  private final UserAccountRepository users;
  private final AuditEventRepository auditEvents;
  private final PasswordEncoder passwordEncoder;
  private final AuditService audits;
  private final RefreshTokenService refreshTokens;
  private final SecureRandom random = new SecureRandom();

  public AdminService(UserAccountRepository users,
      AuditEventRepository auditEvents, PasswordEncoder passwordEncoder,
      AuditService audits, RefreshTokenService refreshTokens) {
    this.users = users;
    this.auditEvents = auditEvents;
    this.passwordEncoder = passwordEncoder;
    this.audits = audits;
    this.refreshTokens = refreshTokens;
  }

  @Transactional(readOnly = true)
  public Page<UserResponse> listUsers(Pageable pageable) {
    return users.findAll(sanitize(pageable, Set.of("email", "name"),
        Sort.unsorted())).map(this::toResponse);
  }

  @Transactional
  public CreateUserResponse createUser(CreateUserDto dto) {
    String email = normalizeEmail(dto.email());
    if (users.findByEmail(email).isPresent()) {
      throw new IllegalArgumentException("Email already exists");
    }
    Set<UserRole> roles = parseRoles(dto.roles());
    String temporaryPassword = generateTemporaryPassword();
    UserAccount user = new UserAccount();
    user.setUuid(UUID.randomUUID());
    user.setEmail(email);
    user.setName(dto.name());
    user.setPasswordHash(passwordEncoder.encode(temporaryPassword));
    user.setActive(true);
    user.setMustChangePassword(true);
    user.setFailedAttempts(0);
    user.setRoles(roles);
    users.save(user);
    audits.record("USER_CREATED", "USER", user.getUuid(),
        "Created user " + user.getEmail());
    UserResponse base = toResponse(user);
    return new CreateUserResponse(base.id(), base.email(), base.name(),
        base.roles(), base.active(), base.mustChangePassword(),
        temporaryPassword);
  }

  @Transactional
  public UserResponse updateUser(UUID id, UpdateUserDto dto, UUID callerUuid) {
    UserAccount user = users.findByUuid(id)
        .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    Set<UserRole> newRoles =
        dto.roles() == null ? null : parseRoles(dto.roles());
    guardLastAdmin(user, newRoles, dto.active());
    guardSelf(user, id, callerUuid, newRoles, dto.active());
    if (dto.name() != null) {
      user.setName(dto.name());
    }
    if (dto.email() != null) {
      String normalized = normalizeEmail(dto.email());
      String current = user.getEmail() == null ? null
          : normalizeEmail(user.getEmail());
      if (!normalized.equals(current)) {
        if (users.findByEmail(normalized).isPresent()) {
          throw new IllegalArgumentException("Email already exists");
        }
        user.setEmail(normalized);
      }
    }
    if (newRoles != null) {
      user.setRoles(newRoles);
    }
    if (dto.active() != null) {
      user.setActive(dto.active());
    }
    users.save(user);
    audits.record("USER_UPDATED", "USER", user.getUuid(),
        "Updated user " + user.getEmail());
    return toResponse(user);
  }

  @Transactional
  public ResetPasswordResponse resetPassword(UUID id) {
    UserAccount user = users.findByUuid(id)
        .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    String temporaryPassword = generateTemporaryPassword();
    user.setPasswordHash(passwordEncoder.encode(temporaryPassword));
    user.setMustChangePassword(true);
    user.setFailedAttempts(0);
    user.setLockedUntil(null);
    users.save(user);
    refreshTokens.revokeAll(user);
    audits.record("USER_PASSWORD_RESET", "USER", user.getUuid(),
        "Password reset for user " + user.getEmail());
    return new ResetPasswordResponse(temporaryPassword);
  }

  @Transactional(readOnly = true)
  public Page<AuditEventDto> listAudit(String q, String eventType,
      Pageable pageable) {
    Pageable safe = sanitize(pageable, Set.of("createdAt", "eventType"),
        Sort.by(Sort.Direction.DESC, "createdAt"));
    return auditEvents
        .findAll(AuditSpecifications.filter(q, eventType), safe)
        .map(e -> new AuditEventDto(
            e.getCreatedAt(),
            e.getEventType(),
            e.getEntityType(),
            e.getEntityUuid(),
            e.getDescription(),
            e.getCorrelationId(),
            e.getUser() == null ? null : e.getUser().getEmail()));
  }

  private static Pageable sanitize(Pageable pageable, Set<String> allowed,
      Sort fallback) {
    List<Sort.Order> orders = new ArrayList<>();
    for (Sort.Order order : pageable.getSort()) {
      if (allowed.contains(order.getProperty())) {
        orders.add(order);
      }
    }
    Sort sort = orders.isEmpty() ? fallback : Sort.by(orders);
    return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(),
        sort);
  }

  private Set<UserRole> parseRoles(Set<String> names) {
    if (names == null || names.isEmpty()) {
      throw new IllegalArgumentException("At least one role is required");
    }
    if (names.stream().anyMatch(name -> name == null)) {
      throw new IllegalArgumentException("Role must not be null");
    }
    try {
      return names.stream()
          .map(name -> name.trim().toUpperCase(Locale.ROOT))
          .map(UserRole::valueOf)
          .collect(Collectors.toCollection(() -> EnumSet.noneOf(UserRole.class)));
    } catch (IllegalArgumentException ex) {
      throw new IllegalArgumentException("Unknown role: " + names);
    }
  }

  private void guardLastAdmin(UserAccount user, Set<UserRole> newRoles,
      Boolean newActive) {
    boolean demotes = newRoles != null
        && user.getRoles().contains(UserRole.ADMIN)
        && !newRoles.contains(UserRole.ADMIN);
    boolean deactivates = Boolean.FALSE.equals(newActive) && user.isActive();
    if (!demotes && !deactivates) {
      return;
    }
    boolean anotherActiveAdmin = users.findAll().stream()
        .anyMatch(other -> !other.getUuid().equals(user.getUuid())
            && other.isActive() && other.getRoles().contains(UserRole.ADMIN));
    if (!anotherActiveAdmin) {
      throw new IllegalArgumentException("Cannot remove the last active ADMIN");
    }
  }

  private void guardSelf(UserAccount user, UUID id, UUID callerUuid,
      Set<UserRole> newRoles, Boolean newActive) {
    if (callerUuid == null || !callerUuid.equals(id)) {
      return;
    }
    if (newRoles != null && user.getRoles().contains(UserRole.ADMIN)
        && !newRoles.contains(UserRole.ADMIN)) {
      throw new IllegalArgumentException("Cannot remove your own ADMIN role");
    }
    if (Boolean.FALSE.equals(newActive)) {
      throw new IllegalArgumentException("Cannot deactivate your own account");
    }
  }

  private static String normalizeEmail(String email) {
    return email.trim().toLowerCase(Locale.ROOT);
  }

  private String generateTemporaryPassword() {
    String password;
    do {
      StringBuilder sb = new StringBuilder(TEMP_PASSWORD_LENGTH);
      for (int i = 0; i < TEMP_PASSWORD_LENGTH; i++) {
        sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
      }
      password = sb.toString();
    } while (!passesPolicy(password));
    return password;
  }

  private static boolean passesPolicy(String value) {
    try {
      PasswordPolicy.validate(value);
      return true;
    } catch (IllegalArgumentException ex) {
      return false;
    }
  }

  private UserResponse toResponse(UserAccount user) {
    Set<String> roles = user.getRoles().stream()
        .map(UserRole::name)
        .collect(Collectors.toSet());
    return new UserResponse(user.getUuid(), user.getEmail(), user.getName(),
        roles, user.isActive(), user.isMustChangePassword());
  }
}
