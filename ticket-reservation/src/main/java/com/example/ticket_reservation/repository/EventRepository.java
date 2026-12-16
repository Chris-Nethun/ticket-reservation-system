package com.example.ticket_reservation.repository;

import com.example.ticket_reservation.model.Event;
import java.util.List;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface EventRepository extends MongoRepository<Event, String> {
    List<Event> findByNameContainingIgnoreCase(String name);
    List<Event> findByNameContainingIgnoreCaseOrVenueContainingIgnoreCase(String name, String venue);
    List<Event> findByOrganizerId(String organizerId);
}
