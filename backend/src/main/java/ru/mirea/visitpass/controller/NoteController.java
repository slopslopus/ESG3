package ru.mirea.visitpass.controller;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ru.mirea.visitpass.dto.note.NoteDto;
import ru.mirea.visitpass.dto.note.NoteResponse;
import ru.mirea.visitpass.security.RoleGuard;
import ru.mirea.visitpass.service.NoteService;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/requests")
public class NoteController {

  private final NoteService notes;

  public NoteController(NoteService notes) {
    this.notes = notes;
  }

  @GetMapping("/{id}/notes")
  public List<NoteResponse> list(@PathVariable UUID id) {
    RoleGuard.requireAny("VIEWER", "OPERATOR", "ADMIN");
    return notes.list(id);
  }

  @PostMapping("/{id}/notes")
  public ResponseEntity<NoteResponse> create(@PathVariable UUID id,
      @Valid @RequestBody NoteDto dto) {
    RoleGuard.requireAny("OPERATOR", "ADMIN");
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(notes.create(id, dto));
  }

  @PutMapping("/notes/{noteId}")
  public NoteResponse update(@PathVariable UUID noteId,
      @Valid @RequestBody NoteDto dto) {
    RoleGuard.requireAny("OPERATOR", "ADMIN");
    return notes.update(noteId, dto);
  }

  @DeleteMapping("/notes/{noteId}")
  public ResponseEntity<Void> delete(@PathVariable UUID noteId) {
    RoleGuard.requireAny("OPERATOR", "ADMIN");
    notes.delete(noteId);
    return ResponseEntity.noContent().build();
  }
}
