import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { collection, getDocs, query, orderBy, limit, where } from 'firebase/firestore';

// Forzar que esta ruta sea dinámica para evitar errores de "Dynamic server usage" en Next.js
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const tipo = searchParams.get('tipo'); // 'presupuestos', 'ventas', o 'todos'
    const limitCount = parseInt(searchParams.get('limit') || '50');
    
    const constraints = [];

    // 1. Filtrar por tipo si es necesario
    if (tipo && tipo !== 'todos') {
      constraints.push(where('coleccion', '==', tipo));
    }

    // 2. Ordenar por fecha descendente
    constraints.push(orderBy('fechaEliminacion', 'desc'));

    // 3. Limitar resultados
    constraints.push(limit(limitCount));
    
    // Construir la query con todas las restricciones
    const q = query(collection(db, 'auditoria'), ...constraints);
    
    const snapshot = await getDocs(q);
    const auditoria = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      // Asegurar que la fecha sea serializable
      fechaEliminacion: doc.data().fechaEliminacion?.toDate?.()?.toISOString() || doc.data().fechaEliminacion
    }));
    
    return NextResponse.json({
      success: true,
      data: auditoria,
      total: auditoria.length
    });
    
  } catch (error) {
    console.error('Error al obtener auditoría:', error);
    // Devolver el mensaje de error real en desarrollo/debug para facilitar diagnóstico
    return NextResponse.json(
      { 
        error: error.message || 'Error interno del servidor',
        code: error.code 
      },
      { status: 500 }
    );
  }
}
