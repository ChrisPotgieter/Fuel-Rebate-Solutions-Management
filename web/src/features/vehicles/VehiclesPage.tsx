import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Edit, Archive, Car, Search, Shield } from 'lucide-react';
import { Card } from '@/components/ui/primitives/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/primitives/dialog';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import FormButton from '@/components/ui/forms/FormButton';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelect from '@/components/ui/forms/FormSelect';
import { checkPermission } from '@/services/permissionsService';
import { useAuthStore } from '@/stores/useAuthStore';
import { vehicleService } from '@/features/catalog/services/vehicleService';
import type { NormalizedVehicle } from '@/types/vehicle';
import { VEHICLE_TYPES } from '@/types/vehicle';

interface VehiclesPageProps {
  companyId: string;
}

const VehiclesPage: React.FC<VehiclesPageProps> = ({
  companyId,
}) => {
  const { uid } = useAuthStore();

  // State management
  const [vehicles, setVehicles] = useState<NormalizedVehicle[]>([]);
  const [filteredVehicles, setFilteredVehicles] = useState<NormalizedVehicle[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [permissionsLoading, setPermissionsLoading] = useState(true);
  const [permissions, setPermissions] = useState<{
    canEdit?: boolean;
    canView?: boolean;
  }>({});
  const [searchTerm, setSearchTerm] = useState('');

  // UI state
  const [showForm, setShowForm] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [editingVehicle, setEditingVehicle] =
    useState<NormalizedVehicle | null>(null);

  // Delete state
  const [deleteData, setDeleteData] = useState<{
    index: number;
    registration: string;
    vehicleId: string;
  } | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    registration: '',
    vehicleType: '',
    currentKm: '',
  });

  const vehicleTypes = [...VEHICLE_TYPES];

  // Load user permissions
  useEffect(() => {
    const loadPermissions = async () => {
      if (!uid) {
        setPermissionsLoading(false);
        return;
      }

      try {
        setPermissionsLoading(true);
        const [canEdit, canView] = await Promise.all([
          checkPermission(uid, companyId, 'canManageVehicles'),
          checkPermission(uid, companyId, 'canManageVehicles'),
        ]);

        setPermissions({
          canEdit: canEdit.hasPermission,
          canView: canView.hasPermission,
        });
      } catch (error) {
        console.error('Error loading permissions:', error);
        toast.error('Failed to load user permissions');
      } finally {
        setPermissionsLoading(false);
      }
    };

    loadPermissions();
  }, [uid, companyId]);

  // Load vehicles from normalized collection
  useEffect(() => {
    if (!uid || !permissions.canView) return;

    const loadVehiclesData = async () => {
      try {
        setLoading(true);
        const vehiclesList =
          await vehicleService.getVehiclesByCompany(companyId, true);
        setVehicles(vehiclesList);
      } catch (error) {
        console.error('Error loading vehicles:', error);
        toast.error('Failed to load vehicles');
      } finally {
        setLoading(false);
      }
    };

    loadVehiclesData();
  }, [uid, companyId, permissions]);

  // Filter vehicles based on search term
  useEffect(() => {
    let filtered = vehicles;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = vehicles.filter(
        (vehicle) =>
          vehicle.vehicleNumber.toLowerCase().includes(term) ||
          vehicle.vehicleType.toLowerCase().includes(term),
      );
    }

    setFilteredVehicles(filtered);
  }, [vehicles, searchTerm]);

  // Add new vehicle
  const handleAddVehicle = async () => {
    if (!uid || !permissions.canEdit) {
      toast.error('You do not have permission to add vehicles');
      return;
    }

    if (
      !formData.registration.trim() ||
      !formData.vehicleType.trim() ||
      !formData.currentKm.trim()
    ) {
      toast.error('All fields are required');
      return;
    }

    try {
      const vehicleData = {
        companyId,
        vehicleNumber: formData.registration.trim(),
        vehicleType: formData.vehicleType.trim(),
        currentKmReading: parseInt(formData.currentKm) || 0,
        isActive: true,
      };

      await vehicleService.addVehicle(vehicleData, uid);

      // Reload vehicles list
      const updatedVehicles =
        await vehicleService.getVehiclesByCompany(companyId, true);
      setVehicles(updatedVehicles);

      resetForm();
      toast.success('Vehicle added successfully');
    } catch (error) {
      console.error('Error adding vehicle:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to add vehicle',
      );
    }
  };

  // Edit vehicle
  const handleEditVehicle = (vehicle: NormalizedVehicle) => {
    setEditingVehicle(vehicle);
    setFormData({
      registration: vehicle.vehicleNumber,
      vehicleType: vehicle.vehicleType,
      currentKm: vehicle.currentKmReading.toString(),
    });
    setShowForm(true);
  };

  // Update vehicle
  const handleUpdateVehicle = async () => {
    if (!uid || !permissions.canEdit || !editingVehicle) {
      toast.error('You do not have permission to edit vehicles');
      return;
    }

    if (
      !formData.registration.trim() ||
      !formData.vehicleType.trim() ||
      !formData.currentKm.trim()
    ) {
      toast.error('All fields are required');
      return;
    }

    try {
      const updates = {
        vehicleNumber: formData.registration.trim(),
        vehicleType: formData.vehicleType.trim(),
        currentKmReading: parseInt(formData.currentKm) || 0,
      };

      await vehicleService.updateVehicle(
        editingVehicle.id,
        updates,
        uid,
      );

      // Reload vehicles list
      const updatedVehicles =
        await vehicleService.getVehiclesByCompany(companyId, true);
      setVehicles(updatedVehicles);

      resetForm();
      toast.success('Vehicle updated successfully');
    } catch (error) {
      console.error('Error updating vehicle:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to update vehicle',
      );
    }
  };

  // Show delete confirmation dialog
  const handleDeleteVehicle = (vehicle: NormalizedVehicle) => {
    if (!uid || !permissions.canEdit) {
      toast.error('You do not have permission to delete vehicles');
      return;
    }

    setDeleteData({
      index: 0,
      registration: vehicle.vehicleNumber,
      vehicleId: vehicle.id,
    });
    setShowDeleteDialog(true);
  };

  // Confirm delete action
  const confirmDeleteVehicle = async () => {
    if (!deleteData || !uid) return;

    const { vehicleId } = deleteData;

    try {
      await vehicleService.archiveVehicle(vehicleId, false, uid);

      // Reload vehicles list
      const updatedVehicles =
        await vehicleService.getVehiclesByCompany(companyId, true);
      setVehicles(updatedVehicles);

      toast.success('Vehicle archived successfully');
      setShowDeleteDialog(false);
      setDeleteData(null);
    } catch (error) {
      console.error('Error archiving vehicle:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to archive vehicle',
      );
    }
  };

  // Cancel delete action
  const cancelDeleteVehicle = () => {
    setShowDeleteDialog(false);
    setDeleteData(null);
  };

  // Handle form submission
  const handleSubmit = () => {
    if (editingVehicle) {
      handleUpdateVehicle();
    } else {
      handleAddVehicle();
    }
  };

  // Reset form
  const resetForm = () => {
    setFormData({ registration: '', vehicleType: '', currentKm: '' });
    setEditingVehicle(null);
    setShowForm(false);
  };

  if (permissionsLoading) {
    return (
      <div className="p-3 sm:p-6 text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <h2 className="text-lg font-medium text-gray-900 mb-2">Loading...</h2>
        <p className="text-gray-600">Checking permissions and loading data.</p>
      </div>
    );
  }

  if (!permissions.canView) {
    return (
      <div className="p-3 sm:p-6 text-center">
        <Shield className="mx-auto h-12 w-12 text-gray-400 mb-4" />
        <h2 className="text-lg font-medium text-gray-900 mb-2">
          Access Denied
        </h2>
        <p className="text-gray-600">
          You do not have permission to view vehicles.
        </p>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vehicles</h1>
          <p className="text-gray-600">
            Company vehicles from business profile
          </p>
        </div>

        <div className="flex gap-3">
          {permissions.canEdit && (
            <FormButton
              label="Add Vehicle"
              onClick={() => {
                setEditingVehicle(null);
                setFormData({
                  registration: '',
                  vehicleType: '',
                  currentKm: '',
                });
                setShowForm(true);
              }}
              className="flex items-center gap-2"
            />
          )}
        </div>
      </div>

      {/* Search */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-center gap-4">
          <div className="flex-1 min-w-64">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400"
                size={16}
              />
              <FormInput
                type="text"
                placeholder="Search vehicles..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Vehicles Table */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-gray-200">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-medium text-gray-900">
              Vehicles ({filteredVehicles.length})
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-primary">
              <tr>
                <th className="px-4 py-3 sm:px-6 sm:py-4 text-left text-xs font-medium text-white uppercase tracking-wider">
                  Vehicle Registration
                </th>
                <th className="px-4 py-3 sm:px-6 sm:py-4 text-left text-xs font-medium text-white uppercase tracking-wider">
                  Vehicle Type
                </th>
                <th className="px-4 py-3 sm:px-6 sm:py-4 text-left text-xs font-medium text-white uppercase tracking-wider">
                  Current KM
                </th>
                <th className="px-4 py-3 sm:px-6 sm:py-4 text-right text-xs font-medium text-white uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 sm:px-6 sm:py-8 text-center text-gray-500"
                  >
                    Loading vehicles...
                  </td>
                </tr>
              ) : filteredVehicles.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 sm:px-6 sm:py-8 text-center text-gray-500"
                  >
                    No vehicles found. Add your first vehicle to get started.
                  </td>
                </tr>
              ) : (
                filteredVehicles.map((vehicle) => (
                  <tr key={vehicle.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 sm:px-6 sm:py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {vehicle.vehicleNumber}
                    </td>
                    <td className="px-4 py-3 sm:px-6 sm:py-4 whitespace-nowrap text-sm text-gray-900">
                      {vehicle.vehicleType}
                    </td>
                    <td className="px-4 py-3 sm:px-6 sm:py-4 whitespace-nowrap text-sm text-gray-900">
                      {vehicle.currentKmReading.toLocaleString()} km
                    </td>
                    <td className="px-4 py-3 sm:px-6 sm:py-4 whitespace-nowrap text-sm font-medium text-right">
                      <div className="flex items-center justify-end gap-2">
                        {permissions.canEdit && (
                          <>
                            <button
                              onClick={() => handleEditVehicle(vehicle)}
                              className="text-gray-600 hover:text-blue-900 p-1"
                              title="Edit Vehicle"
                            >
                              <Edit size={18} />
                            </button>
                            <button
                              onClick={() => handleDeleteVehicle(vehicle)}
                              className="text-gray-600 hover:text-red-900 p-1"
                              title="Archive Vehicle"
                            >
                              <Archive size={18} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Vehicle Form Dialog */}
      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          setShowForm(open);
        }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Car size={20} />
              {editingVehicle ? 'Edit Vehicle' : 'Add New Vehicle'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {!editingVehicle && (
              <div className="max-w-7xl mb-4 bg-primary/5 border border-primary/20 text-primary rounded-lg p-4 text-sm">
                The odometer (km) reading you enter will be permanently saved
                and cannot be edited later. Continue only if the information is
                correct.
              </div>
            )}
            <FormInput
              label="Vehicle Registration"
              type="text"
              value={formData.registration}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  registration: e.target.value,
                }))
              }
              placeholder="e.g., ABC123GP"
              isMandatory
            />

            <FormSelect
              label="Vehicle Type"
              name="vehicleType"
              options={vehicleTypes as string[]}
              value={formData.vehicleType}
              onChange={(value) =>
                setFormData((prev) => ({ ...prev, vehicleType: value }))
              }
              placeholder="Select vehicle type"
              isMandatory
            />

            <FormInput
              label="Current KM Reading"
              type="text"
              value={formData.currentKm}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, currentKm: e.target.value }))
              }
              disabled={Boolean(editingVehicle)}
              readOnly={Boolean(editingVehicle)}
              className={
                editingVehicle
                  ? 'bg-gray-100 text-gray-600 cursor-not-allowed'
                  : undefined
              }
              placeholder="e.g., 50000"
              isMandatory
            />

            <div className="flex gap-3 pt-4">
              <FormButton
                label={editingVehicle ? 'Update Vehicle' : 'Add Vehicle'}
                onClick={handleSubmit}
              />

              <FormButton
                label="Cancel"
                onClick={resetForm}
                className="bg-gray-500 hover:bg-gray-600"
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={showDeleteDialog}
        onClose={cancelDeleteVehicle}
        onConfirm={confirmDeleteVehicle}
        title="Archive Vehicle"
        message={`Are you sure you want to archive "${deleteData?.registration}"? It will be hidden from the active vehicles list but can be restored later.`}
        type="archive"
        confirmText="Archive Vehicle"
      />
    </div>
  );
};

export default VehiclesPage;
