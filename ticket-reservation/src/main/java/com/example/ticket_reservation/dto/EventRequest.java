package com.example.ticket_reservation.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record EventRequest(
        @NotBlank(message = "Event name is required") String name,
        @NotBlank(message = "Venue is required") String venue,
        @NotNull(message = "Date is required") LocalDate eventDate,
        @Positive(message = "Total seats must be greater than zero") int totalSeats,
        @Positive(message = "Ticket price must be greater than zero") BigDecimal ticketPrice
) {
}
