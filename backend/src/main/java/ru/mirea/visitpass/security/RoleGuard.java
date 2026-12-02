package ru.mirea.visitpass.security;

import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import ru.mirea.visitpass.error.ForbiddenException;

public final class RoleGuard {

  private RoleGuard() {
  }

  public static void requireAny(String... allowed) {
    Authentication auth =
        SecurityContextHolder.getContext().getAuthentication();
    Set<String> have = auth == null ? Set.of()
        : auth.getAuthorities().stream()
            .map(GrantedAuthority::getAuthority)
            .collect(Collectors.toSet());
    Set<String> expanded = new HashSet<>(have);
    if (expanded.contains("ROLE_ADMIN")) {
      expanded.add("ROLE_OPERATOR");
      expanded.add("ROLE_VIEWER");
    }
    if (expanded.contains("ROLE_OPERATOR")) {
      expanded.add("ROLE_VIEWER");
    }
    for (String role : allowed) {
      if (expanded.contains("ROLE_" + role)) {
        return;
      }
    }
    if (auth == null || !auth.isAuthenticated()
        || have.contains("ROLE_ANONYMOUS")) {
      throw new InsufficientAuthenticationException(
          "Authentication required");
    }
    throw new ForbiddenException("Access denied");
  }

  public static void requireAdmin() {
    requireAny("ADMIN");
  }
}
