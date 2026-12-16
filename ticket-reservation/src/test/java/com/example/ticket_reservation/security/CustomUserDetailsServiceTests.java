package com.example.ticket_reservation.security;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.ticket_reservation.model.AppUser;
import com.example.ticket_reservation.model.Role;
import com.example.ticket_reservation.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

class CustomUserDetailsServiceTests {

    @Test
    void customerRoleUsesSpringSecurityRolePrefix() {
        UserRepository userRepository = mock(UserRepository.class);
        AppUser customer = new AppUser();
        customer.setUsername("customer");
        customer.setPassword("encoded-password");
        customer.setRole(Role.CUSTOMER);
        when(userRepository.findByUsername("customer")).thenReturn(Optional.of(customer));

        UserDetails user = new CustomUserDetailsService(userRepository).loadUserByUsername("customer");

        assertTrue(user.getAuthorities().contains(new SimpleGrantedAuthority("ROLE_CUSTOMER")));
    }
}
