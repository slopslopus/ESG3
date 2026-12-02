package ru.mirea.visitpass.controller;

import java.util.Set;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

public final class PageParams {

  public static final int MAX_PAGE_SIZE = 100;

  private PageParams() {
  }

  public static Pageable of(int page, int size, String sort, String dir,
      Set<String> allowed) {
    if (page < 0) {
      throw new IllegalArgumentException("page must be >= 0");
    }
    if (size < 1 || size > MAX_PAGE_SIZE) {
      throw new IllegalArgumentException(
          "size must be between 1 and " + MAX_PAGE_SIZE);
    }
    if (!allowed.contains(sort)) {
      throw new IllegalArgumentException("Unknown sort field: " + sort);
    }
    Sort.Direction direction =
        "desc".equalsIgnoreCase(dir) ? Sort.Direction.DESC
            : Sort.Direction.ASC;
    return PageRequest.of(page, size, Sort.by(direction, sort));
  }
}
