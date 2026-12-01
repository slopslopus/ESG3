package ru.mirea.visitpass.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import ru.mirea.visitpass.domain.Visitor;

public interface VisitorRepository extends JpaRepository<Visitor, Long> {
}
