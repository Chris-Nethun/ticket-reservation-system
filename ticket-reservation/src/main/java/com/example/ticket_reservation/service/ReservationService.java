package com.example.ticket_reservation.service;

import com.example.ticket_reservation.dto.ReservationRequest;
import com.example.ticket_reservation.dto.ReservationResponse;
import com.example.ticket_reservation.dto.ReservationUpdateRequest;
import com.example.ticket_reservation.exception.ApiException;
import com.example.ticket_reservation.model.Event;
import com.example.ticket_reservation.model.Reservation;
import com.example.ticket_reservation.model.ReservationStatus;
import com.example.ticket_reservation.repository.EventRepository;
import com.example.ticket_reservation.repository.ReservationRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
public class ReservationService {

    private final ReservationRepository reservationRepository;
    private final EventRepository eventRepository;
    private final MongoTemplate mongoTemplate;

    public ReservationService(
            ReservationRepository reservationRepository,
            EventRepository eventRepository,
            MongoTemplate mongoTemplate
    ) {
        this.reservationRepository = reservationRepository;
        this.eventRepository = eventRepository;
        this.mongoTemplate = mongoTemplate;
    }

    public ReservationResponse createReservation(String userId, ReservationRequest request) {
        Event event = eventRepository.findById(request.eventId())
                .orElseThrow(() -> new ApiException("Event not found"));

        if (reservationRepository.existsByEventIdAndUserIdAndStatus(
                request.eventId(), userId, ReservationStatus.CONFIRMED)) {
            throw new ApiException("Reservation already exists for this user and event", HttpStatus.CONFLICT);
        }

        reserveSeats(request.eventId(), request.seats());
        BigDecimal amount = event.getTicketPrice().multiply(BigDecimal.valueOf(request.seats()));

        Reservation reservation = new Reservation();
        reservation.setUserId(userId);
        reservation.setEventId(request.eventId());
        reservation.setCode(UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        reservation.setSeats(request.seats());
        reservation.setAmount(amount);
        reservation.setStatus(ReservationStatus.CONFIRMED);

        Reservation saved = reservationRepository.save(reservation);
        return mapToResponse(saved);
    }

    public List<ReservationResponse> getReservationsForUser(String userId) {
        return reservationRepository.findByUserId(userId).stream()
                .filter(reservation -> reservation.getStatus() == ReservationStatus.CONFIRMED)
                .map(this::mapToResponse)
                .toList();
    }

    public List<ReservationResponse> getReservationsForStaff(String username, boolean admin) {
        List<String> eventIds = admin
                ? List.of()
                : eventRepository.findByOrganizerId(username).stream().map(Event::getId).toList();
        return reservationRepository.findAll().stream()
                .filter(reservation -> reservation.getStatus() == ReservationStatus.CONFIRMED)
                .filter(reservation -> admin || eventIds.contains(reservation.getEventId()))
                .map(this::mapToResponse)
                .toList();
    }

    public ReservationResponse updateReservation(
            String reservationId,
            String username,
            ReservationUpdateRequest request
    ) {
        Reservation reservation = findReservation(reservationId);
        ensureOwnerOrAdmin(reservation, username);
        if (reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new ApiException("Cancelled reservations cannot be updated", HttpStatus.CONFLICT);
        }

        int seatDifference = request.seats() - reservation.getSeats();
        Event event = eventRepository.findById(reservation.getEventId())
                .orElseThrow(() -> new ApiException("Event for this reservation not found", HttpStatus.NOT_FOUND));
        if (seatDifference > 0) {
            reserveSeats(event.getId(), seatDifference);
        } else if (seatDifference < 0) {
            releaseSeats(event.getId(), -seatDifference);
        }

        reservation.setSeats(request.seats());
        reservation.setAmount(event.getTicketPrice().multiply(BigDecimal.valueOf(request.seats())));
        return mapToResponse(reservationRepository.save(reservation));
    }

    public ReservationResponse cancelReservation(String reservationId, String username) {
        Reservation reservation = reservationRepository.findById(reservationId)
                .orElseThrow(() -> new ApiException("Reservation not found", HttpStatus.NOT_FOUND));
        ensureOwnerOrAdmin(reservation, username);

        if (reservation.getStatus() == ReservationStatus.CANCELLED) {
            throw new ApiException("Reservation is already cancelled", HttpStatus.CONFLICT);
        }

        Event event = eventRepository.findById(reservation.getEventId())
                .orElseThrow(() -> new ApiException("Event for this reservation not found", HttpStatus.NOT_FOUND));

        releaseSeats(event.getId(), reservation.getSeats());
        reservation.setStatus(ReservationStatus.CANCELLED);
        Reservation updated = reservationRepository.save(reservation);
        return mapToResponse(updated);
    }

    private Reservation findReservation(String reservationId) {
        return reservationRepository.findById(reservationId)
                .orElseThrow(() -> new ApiException("Reservation not found", HttpStatus.NOT_FOUND));
    }

    private void ensureOwnerOrAdmin(Reservation reservation, String username) {
        boolean admin = SecurityContextHolder.getContext().getAuthentication().getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"));
        if (!admin && !reservation.getUserId().equals(username)) {
            throw new ApiException("Reservation not found", HttpStatus.NOT_FOUND);
        }
    }

    private void reserveSeats(String eventId, int seats) {
        Event updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(eventId).and("availableSeats").gte(seats)),
                new Update().inc("availableSeats", -seats),
                FindAndModifyOptions.options().returnNew(true),
                Event.class
        );
        if (updated == null) {
            throw new ApiException("Not enough seats available", HttpStatus.CONFLICT);
        }
    }

    private void releaseSeats(String eventId, int seats) {
        mongoTemplate.updateFirst(
                Query.query(Criteria.where("_id").is(eventId)),
                new Update().inc("availableSeats", seats),
                Event.class
        );
    }

    private ReservationResponse mapToResponse(Reservation reservation) {
        return new ReservationResponse(
                reservation.getId(),
                reservation.getUserId(),
                reservation.getEventId(),
                reservation.getCode(),
                reservation.getSeats(),
                reservation.getAmount(),
                reservation.getStatus()
        );
    }
}
