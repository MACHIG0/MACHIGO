-- El administrador puede borrar documentos de conductores (por ejemplo, al dar de baja a alguien).
create policy driver_docs_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'driver-docs' and (select private.is_admin()));
