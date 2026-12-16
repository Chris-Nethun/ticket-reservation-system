package com.example.ticket_reservation.service;

import com.example.ticket_reservation.dto.EventRequest;
import com.example.ticket_reservation.dto.EventResponse;
import com.example.ticket_reservation.exception.ApiException;
import com.example.ticket_reservation.model.Event;
import com.example.ticket_reservation.model.ReservationStatus;
import com.example.ticket_reservation.repository.EventRepository;
import com.example.ticket_reservation.repository.ReservationRepository;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class EventService {

    private final EventRepository eventRepository;
    private final ReservationRepository reservationRepository;

    public EventService(EventRepository eventRepository, ReservationRepository reservationRepository) {
        this.eventRepository = eventRepository;
        this.reservationRepository = reservationRepository;
    }

    public EventResponse createEvent(EventRequest request, String organizerId) {
        Event event = new Event();
        event.setName(request.name());
        event.setVenue(request.venue());
        event.setEventDate(request.eventDate());
        event.setTotalSeats(request.totalSeats());
        event.setAvailableSeats(request.totalSeats());
        event.setTicketPrice(request.ticketPrice());
        event.setOrganizerId(organizerId);
        Event saved = eventRepository.save(event);
        return mapToResponse(saved);
    }

    public List<EventResponse> getAllEvents(String keyword) {
        List<Event> events = keyword == null || keyword.isBlank()
                ? eventRepository.findAll()
                : eventRepository.findByNameContainingIgnoreCaseOrVenueContainingIgnoreCase(keyword.trim(), keyword.trim());
        return events.stream().map(this::mapToResponse).toList();
    }

    public EventResponse getEventById(String id) {
        Event event = eventRepository.findById(id)
                .orElseThrow(() -> new ApiException("Event not found"));
        return mapToResponse(event);
    }

    public EventResponse updateEvent(String id, EventRequest request, String username, boolean admin) {
        Event event = eventRepository.findById(id)
                .orElseThrow(() -> new ApiException("Event not found"));
        if (!admin && !username.equals(event.getOrganizerId())) {
            throw new ApiException("You can only edit your own events", HttpStatus.FORBIDDEN);
        }

        int bookedSeats = event.getTotalSeats() - event.getAvailableSeats();
        if (request.totalSeats() < bookedSeats) {
            throw new ApiException("Total seats cannot be less than the number already booked", HttpStatus.CONFLICT);
        }
        event.setName(request.name());
        event.setVenue(request.venue());
        event.setEventDate(request.eventDate());
        event.setTotalSeats(request.totalSeats());
        event.setTicketPrice(request.ticketPrice());
        event.setAvailableSeats(request.totalSeats() - bookedSeats);

        Event updated = eventRepository.save(event);
        return mapToResponse(updated);
    }

    public void deleteEvent(String id) {
        if (!eventRepository.existsById(id)) {
            throw new ApiException("Event not found", HttpStatus.NOT_FOUND);
        }
        if (reservationRepository.existsByEventIdAndStatus(id, ReservationStatus.CONFIRMED)) {
            throw new ApiException("Cannot delete an event with confirmed reservations", HttpStatus.CONFLICT);
        }
        eventRepository.deleteById(id);
    }

    public boolean isOrganizer(String eventId, String username) {
        return eventRepository.findById(eventId)
                .map(event -> username.equals(event.getOrganizerId()))
                .orElse(false);
    }

    private EventResponse mapToResponse(Event event) {
        return new EventResponse(
                event.getId(),
                event.getName(),
                event.getVenue(),
                event.getEventDate(),
                event.getTotalSeats(),
                event.getAvailableSeats(),
                event.getTicketPrice(),
                event.getOrganizerId()
        );
    }
}
