package ru.mirea.visitpass.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.time.LocalDateTime;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Daily purge of revoked or expired refresh sessions. */
@Component
public class SessionCleanupScheduler {

  private static final Logger log = LoggerFactory.getLogger(SessionCleanupScheduler.class);

  @PersistenceContext
  private EntityManager entityManager;

  @Scheduled(cron = "0 0 3 * * *")
  @Transactional
  public void purgeExpiredSessions() {
    int deleted =
        entityManager
            .createQuery(
                "DELETE FROM RefreshSession s WHERE s.revokedAt IS NOT NULL OR s.expiresAt <= :now")
            .setParameter("now", LocalDateTime.now())
            .executeUpdate();
    if (deleted > 0) {
      log.info("Purged {} revoked/expired refresh sessions", deleted);
    }
  }
}
