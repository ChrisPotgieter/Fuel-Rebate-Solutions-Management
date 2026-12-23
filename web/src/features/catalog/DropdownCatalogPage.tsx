import CatalogPage from './CatalogPage';


export default function DropDownCatalog() {
  return (
    <div>
      <CatalogPage catalogCollection="vehicleTypes" title="Vehicle Types" />
<CatalogPage catalogCollection="productTypes" title="Product Types" />
<CatalogPage catalogCollection="workDescriptions" title="Work Descriptions" />
    </div>
  );
}
