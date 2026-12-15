import { describe, it, expect, afterEach } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavbarComponent } from './navbar.component';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { environment } from '../../../../environments/environment';

describe('NavbarComponent: enlace a Kafka UI', () => {
  const urlOriginal = environment.kafkaUiUrl;

  afterEach(() => {
    environment.kafkaUiUrl = urlOriginal;
    TestBed.resetTestingModule();
  });

  function crear(opciones: { admin: boolean; url: string }): HTMLElement {
    // NavbarComponent lee environment.kafkaUiUrl al construirse
    environment.kafkaUiUrl = opciones.url;
    TestBed.configureTestingModule({
      imports: [NavbarComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: signal(true),
            isAdmin: signal(opciones.admin),
            isCustomer: signal(false),
            canManageCatalog: signal(opciones.admin),
            canSeeMetrics: signal(opciones.admin),
            activeUser: signal('Admin'),
            userInitials: signal('A'),
            logout: () => undefined,
          },
        },
        { provide: CartService, useValue: { itemCount: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(NavbarComponent);
    fixture.componentInstance.toggleMobileMenu(); // abre el menú móvil para cubrir ambos
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('ADMIN con URL configurada: enlace en escritorio y móvil, en pestaña nueva', () => {
    const url = 'https://ejemplo.execute-api.us-east-1.amazonaws.com/kafka-ui/';
    const el = crear({ admin: true, url });
    for (const id of ['kafka-ui', 'kafka-ui-movil']) {
      const a = el.querySelector<HTMLAnchorElement>(`[data-testid="${id}"]`);
      expect(a, id).not.toBeNull();
      expect(a!.getAttribute('href')).toBe(url);
      expect(a!.getAttribute('target')).toBe('_blank');
      expect(a!.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a!.getAttribute('aria-label')).toBe('Abrir Kafka UI en una pestaña nueva');
      expect(a!.textContent?.trim()).toBe('Kafka UI');
    }
  });

  it('ADMIN con URL vacía: no hay enlace', () => {
    const el = crear({ admin: true, url: '' });
    expect(el.querySelector('[data-testid="kafka-ui"]')).toBeNull();
    expect(el.querySelector('[data-testid="kafka-ui-movil"]')).toBeNull();
  });

  it('sin rol ADMIN: no hay enlace aunque haya URL', () => {
    const el = crear({ admin: false, url: 'https://ejemplo/kafka-ui/' });
    expect(el.querySelector('[data-testid="kafka-ui"]')).toBeNull();
    expect(el.querySelector('[data-testid="kafka-ui-movil"]')).toBeNull();
  });
});
