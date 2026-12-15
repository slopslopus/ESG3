package ru.mirea.visitpass.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PasswordPolicyTest {

  @Test
  void tooShortThrows() {
    assertThrows(IllegalArgumentException.class,
        () -> PasswordPolicy.validate("abc"));
  }

  @Test
  void noDigitThrows() {
    assertThrows(IllegalArgumentException.class,
        () -> PasswordPolicy.validate("password"));
  }

  @Test
  void validPasswordPasses() {
    assertDoesNotThrow(() -> PasswordPolicy.validate("Pass1234"));
  }

}
