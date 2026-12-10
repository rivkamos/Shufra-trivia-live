import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CSRF_HEADER } from '../domain/auth-rules';
import { API_URL } from '../tokens';

/** Marks changing requests to our API as coming from this app. Never sent anywhere else. */
export const csrfInterceptor: HttpInterceptorFn = (request, next) => {
  const ours = request.url.startsWith(`${inject(API_URL)}/`);
  const changes = request.method !== 'GET' && request.method !== 'HEAD';
  return next(ours && changes ? request.clone({ setHeaders: { [CSRF_HEADER]: '1' } }) : request);
};
