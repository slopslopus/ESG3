package ru.mirea.visitpass.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.web.filter.OncePerRequestFilter;
import ru.mirea.visitpass.error.GlobalExceptionHandler;

import java.io.IOException;
import java.util.UUID;

@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter extends OncePerRequestFilter {

  public static final String HEADER = "X-Correlation-ID";

  private static final int MAX_LENGTH = 128;


  @Override
  protected void doFilterInternal(HttpServletRequest request,
      HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String correlationId = request.getHeader(HEADER);
    if (correlationId == null || correlationId.isBlank()) {
      correlationId = UUID.randomUUID().toString();
    } else if (correlationId.length() > MAX_LENGTH) {
      correlationId = correlationId.substring(0, MAX_LENGTH);
    }
    MDC.put(GlobalExceptionHandler.CORRELATION_ID_KEY, correlationId);
    request.setAttribute(GlobalExceptionHandler.CORRELATION_ID_KEY, correlationId);
    response.setHeader(HEADER, correlationId);
    try {
      chain.doFilter(request, response);
    } finally {
      MDC.remove(GlobalExceptionHandler.CORRELATION_ID_KEY);
    }
  }
}
