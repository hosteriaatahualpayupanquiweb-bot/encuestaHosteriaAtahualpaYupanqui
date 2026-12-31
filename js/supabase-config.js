/* =============================================================
   Configuración de conexión a Supabase
   ------------------------------------------------------------
   La publishable key es una clave PÚBLICA por diseño: solo
   permite lo que las políticas RLS autorizan (los huéspedes
   únicamente INSERTAR respuestas con token válido; nadie puede
   leer tablas sin la frase del panel).
   ⚠️ NUNCA poner aquí la secret key ni la service_role key.
   ============================================================= */
window.SupabaseConfig = {
  url: 'https://baomalayoqesxpyrwuqt.supabase.co',
  key: 'sb_publishable_p8C-f5b4e3KdUQyPIuTZEQ_9FyAppH1',

  /* Cliente y encuesta de esta web (deben existir en la base,
     ver supabase/alta-hosteria.sql) */
  clienteSlug: 'atahualpa',
  encuestaSlug: 'recepcion',

  /* Frase que el panel envía a la RPC panel_datos tras el login
     admin/123456 (en la base se guarda solo su hash SHA-256).
     Cambiarla = actualizar aquí + UPDATE en private.frases_panel */
  panelFrase: '123456'
};
